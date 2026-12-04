import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import fs from 'node:fs/promises';
import type { SignatureDocument } from '../../src/lib/signature.ts';

export function project(): SignatureDocument {
  return {
    version: 1,
    strokes: [
      {
        id: 'loop',
        device: 'pen',
        points: Array.from({ length: 65 }, (_, i) => {
          const t = (i / 64) * Math.PI * 3;
          return [200 + Math.cos(t) * 95, 160 + Math.sin(t) * 60, 0.25 + i / 100, i * 10];
        }),
      },
      {
        id: 'dot',
        device: 'mouse',
        points: [
          [325, 90, 0.5, 900],
          [325, 90, 0.5, 930],
        ],
      },
    ],
    ink: { color: '#222522', size: 10, smoothing: 0.5 },
    playback: { timing: 'custom', duration: 3500, pause: 1000, loop: true },
    padding: 0,
  };
}

export async function load(page: Page, value = project()) {
  const name = `example-${crypto.randomUUID()}.scribblr.json`;
  await page.locator('input[type=file]').setInputFiles({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(value)),
  });
  await expect(
    page.getByText(`Opened ${name}. Your signature is ready to edit.`, { exact: true }),
  ).toBeVisible();
  const download = page.getByRole('button', { name: 'Download animated SVG' });
  if (value.strokes.length) await expect(download).toBeEnabled();
  else await expect(download).toBeDisabled();
}

export async function downloadSvg(page: Page, animated = true) {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('button', { name: animated ? 'Download animated SVG' : 'Static SVG', exact: true })
    .click();
  return fs.readFile((await (await pending).path())!, 'utf8');
}

export async function savedProject(page: Page): Promise<SignatureDocument> {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save editable project' }).click();
  return JSON.parse(await fs.readFile((await (await pending).path())!, 'utf8'));
}

export const previewSvg = (page: Page) => page.getByTestId('signature-preview').locator('svg');

export async function inkBox(page: Page) {
  return previewSvg(page).evaluate(svg => {
    const root = svg as SVGSVGElement;
    const view = root.viewBox.baseVal;
    const completed = root.querySelector('.still') as SVGGElement;
    completed.style.display = 'inline';
    const ink = completed.getBBox();
    completed.style.removeProperty('display');
    return {
      view: { x: view.x, y: view.y, width: view.width, height: view.height },
      ink: { x: ink.x, y: ink.y, width: ink.width, height: ink.height },
    };
  });
}

export async function installPointerHarness(page: Page) {
  // Synthetic PointerEvents have no native capture. Real capture has its own browser test.
  await page.getByRole('img', { name: /Signature drawing pad/ }).evaluate(element => {
    const svg = element as SVGSVGElement;
    svg.setPointerCapture = () => {};
    svg.hasPointerCapture = () => false;
  });
}

type PointerInput = {
  type: string;
  id: number;
  x: number;
  y: number;
  primary?: boolean;
  device?: string;
  pressure?: number;
  time?: number;
};

export async function pointer(page: Page, input: PointerInput) {
  return page.getByRole('img', { name: /Signature drawing pad/ }).evaluate((element, input) => {
    const svg = element as SVGSVGElement;
    const bounds = svg.getBoundingClientRect();
    const clientX = bounds.x + bounds.width * input.x;
    const clientY = bounds.y + bounds.height * input.y;
    const location = new DOMPoint(clientX, clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    const event = new PointerEvent(input.type, {
      bubbles: true,
      pointerId: input.id,
      isPrimary: input.primary ?? true,
      pointerType: input.device ?? 'touch',
      button: 0,
      buttons: input.type === 'pointerup' ? 0 : 1,
      pressure: input.pressure ?? 0.5,
      clientX,
      clientY,
    });
    if (input.time !== undefined) Object.defineProperty(event, 'timeStamp', { value: input.time });
    svg.dispatchEvent(event);
    return { x: location.x, y: location.y };
  }, input);
}

export async function clipboard(page: Page, mode: 'capture' | 'denied' | 'missing' = 'capture') {
  await page.evaluate(mode => {
    const target = window as Window & { testClipboard?: string[] };
    target.testClipboard = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value:
        mode === 'missing'
          ? undefined
          : {
              writeText: async (text: string) => {
                if (mode === 'denied')
                  throw new DOMException('Clipboard access denied', 'NotAllowedError');
                target.testClipboard!.push(text);
              },
            },
    });
  }, mode);
}

export async function copiedMarkup(page: Page) {
  return page.evaluate(() =>
    (window as Window & { testClipboard: string[] }).testClipboard.at(-1)!,
  );
}

export async function rasterize(page: Page, markups: string[], widths: number[]) {
  return page.evaluate(
    async ({ markups, widths }) => {
      const results = [];
      for (const text of markups) {
        const xml = new DOMParser().parseFromString(text, 'image/svg+xml');
        if (xml.querySelector('parsererror')) throw new Error('Export is invalid XML.');
        const ratio =
          Number(xml.documentElement.getAttribute('height')) /
          Number(xml.documentElement.getAttribute('width'));
        const image = new Image();
        const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
        try {
          image.src = url;
          await image.decode();
          const samples = [];
          for (const width of widths) {
            const height = Math.max(1, Math.round(width * ratio));
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext('2d')!;
            context.drawImage(image, 0, 0, width, height);
            const data = context.getImageData(0, 0, width, height).data;
            let left = width,
              right = -1,
              top = height,
              bottom = -1;
            for (let y = 0; y < height; y++)
              for (let x = 0; x < width; x++) {
                if (data[(y * width + x) * 4 + 3] === 0) continue;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
              }
            samples.push({ width, height, left, right, top, bottom, png: canvas.toDataURL() });
          }
          results.push(samples);
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      return results;
    },
    { markups, widths },
  );
}
