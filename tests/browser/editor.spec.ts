import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import { project, load } from './helpers.ts';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('draw, undo, redo, and clear work without malformed SVG', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const pad = page.getByRole('img', { name: /Signature drawing pad/ });
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.35, { steps: 18 });
  await page.mouse.up();
  await expect(page.getByText(/1 stroke ·/)).toBeVisible();
  await expect(page.getByTestId('signature-preview').locator('animate')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo last stroke' }).click();
  await expect(page.getByRole('button', { name: 'Download animated SVG' })).toBeDisabled();
  await page.getByRole('button', { name: 'Redo last stroke' }).click();
  await expect(page.getByRole('button', { name: 'Download animated SVG' })).toBeEnabled();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByText('Ready when you are')).toBeVisible();
  expect(errors).toEqual([]);
});

test('crop follows rendered ink, responds to pen size and padding, and stays fixed during playback', async ({
  page,
}) => {
  await load(page);
  const result = await page
    .getByTestId('signature-preview')
    .locator('svg')
    .evaluate(svg => {
      const root = svg as SVGSVGElement;
      const final = root.querySelector('.still') as SVGGElement;
      final.style.display = 'inline';
      const b = final.getBBox();
      final.style.display = '';
      const view = root.viewBox.baseVal;
      return {
        ink: { x: b.x, y: b.y, width: b.width, height: b.height },
        view: { x: view.x, y: view.y, width: view.width, height: view.height },
      };
    });
  for (const key of ['x', 'y', 'width', 'height'] as const)
    expect(Math.abs(result.ink[key] - result.view[key])).toBeLessThan(0.03);
  const initial = result.view;
  await page.getByLabel('Export padding', { exact: true }).fill('12');
  await expect
    .poll(() => page.getByTestId('signature-preview').locator('svg').getAttribute('viewBox'))
    .not.toBe(`${initial.x} ${initial.y} ${initial.width} ${initial.height}`);
  const padded = await page
    .getByTestId('signature-preview')
    .locator('svg')
    .evaluate(svg => (svg as SVGSVGElement).viewBox.baseVal.width);
  expect(padded - initial.width).toBeCloseTo(24, 1);
  await page.getByLabel('Pen size', { exact: true }).fill('24');
  const thicker = await page
    .getByTestId('signature-preview')
    .locator('svg')
    .evaluate(svg => (svg as SVGSVGElement).viewBox.baseVal.height);
  expect(thicker).toBeGreaterThan(initial.height + 24);
  const boxes = await page
    .getByTestId('signature-preview')
    .locator('svg')
    .evaluate(svg => {
      const root = svg as SVGSVGElement;
      root.pauseAnimations();
      return [0, 0.2, 1.5, 3.6].map(t => {
        root.setCurrentTime(t);
        return root.getAttribute('viewBox');
      });
    });
  expect(new Set(boxes).size).toBe(1);
});

test('native animation preserves stroke order and completes at the final geometry', async ({
  page,
}) => {
  await load(page);
  const data = await page
    .getByTestId('signature-preview')
    .locator('svg')
    .evaluate(svg => {
      const root = svg as SVGSVGElement;
      root.pauseAnimations();
      const moving = [...root.querySelectorAll('.moving>g>path')] as SVGPathElement[];
      const final = [...root.querySelectorAll('clipPath>path')] as SVGPathElement[];
      return [0, 1, 3.6].map(t => {
        root.setCurrentTime(t);
        return {
          time: t,
          lengths: moving.map(p => p.getTotalLength()),
          finals: final.map(p => p.getTotalLength()),
        };
      });
    });
  expect(data[1].lengths[0]).toBeGreaterThan(data[0].lengths[0]);
  expect(data[1].lengths[1]).toBe(0);
  expect(data[2].lengths[0]).toBeCloseTo(data[2].finals[0], 1);
  expect(data[2].lengths[1]).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Pause preview' }).click();
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible();
  await page.getByRole('button', { name: 'Replay signature' }).click();
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible();
});

test('animated and static downloads are valid, tightly cropped, and embeddable as images', async ({
  page,
}) => {
  await load(page);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download animated SVG' }).click();
  const file = await pending;
  const markup = await fs.readFile((await file.path())!, 'utf8');
  expect(markup).toContain('<animate');
  expect(markup).toContain('clipPathUnits="userSpaceOnUse"');
  const image = await page.evaluate(async text => {
    const parsed = new DOMParser().parseFromString(text, 'image/svg+xml');
    const invalid = !!parsed.querySelector('parsererror');
    const root = parsed.documentElement;
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    const img = new Image();
    img.src = url;
    await img.decode();
    document.body.append(img);
    const dimensions = { width: img.naturalWidth, height: img.naturalHeight };
    img.remove();
    URL.revokeObjectURL(url);
    return {
      invalid,
      dimensions,
      width: Number(root.getAttribute('width')),
      height: Number(root.getAttribute('height')),
    };
  }, markup);
  expect(image.invalid).toBe(false);
  expect(image.dimensions.width).toBeGreaterThan(0);
  expect(image.width).toBeLessThan(400);
  expect(image.height).toBeLessThan(200);
  const staticPending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Static SVG', exact: true }).click();
  const staticMarkup = await fs.readFile((await (await staticPending).path())!, 'utf8');
  expect(staticMarkup).not.toContain('<animate');
  expect(staticMarkup.match(/viewBox="([^"]+)"/)![1]).toBe(markup.match(/viewBox="([^"]+)"/)![1]);
});

test('a project round-trips and invalid imports leave the current signature intact', async ({
  page,
}) => {
  await load(page);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save editable project' }).click();
  const saved = JSON.parse(await fs.readFile((await (await pending).path())!, 'utf8'));
  expect(saved).toEqual(project());
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{bad') });
  await expect(page.getByRole('alert')).toContainText('valid Scribblr JSON');
  await expect(page.getByText(/2 strokes ·/)).toBeVisible();
  await load(page, saved);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the downloaded SVG visibly animates inside a plain img element', async ({ page }) => {
  const value = project();
  value.playback.duration = 5000;
  value.playback.pause = 0;
  value.playback.loop = false;
  await load(page, value);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download animated SVG' }).click();
  const markup = await fs.readFile((await (await pending).path())!, 'utf8');
  await page.evaluate(async text => {
    const img = document.createElement('img');
    img.id = 'export-embedding-check';
    img.style.cssText =
      'position:fixed;left:10px;top:10px;width:400px;height:auto;background:white;z-index:999';
    img.src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    document.body.append(img);
    await img.decode();
  }, markup);
  const image = page.locator('#export-embedding-check');
  const first = await image.screenshot({ animations: 'allow' });
  await expect
    .poll(async () => first.equals(await image.screenshot({ animations: 'allow' })), {
      timeout: 3500,
      intervals: [150, 250, 400],
    })
    .toBe(false);
});

test('content fitting is independent of drawing position and handles a single dot', async ({
  page,
}) => {
  await load(page);
  const size = async () =>
    page
      .getByTestId('signature-preview')
      .locator('svg')
      .evaluate(svg => {
        const box = (svg as SVGSVGElement).viewBox.baseVal;
        return { width: box.width, height: box.height, x: box.x, y: box.y };
      });
  const first = await size();
  const moved = project();
  moved.strokes.forEach(stroke =>
    stroke.points.forEach(point => {
      point[0] += 400;
      point[1] -= 300;
    }),
  );
  await load(page, moved);
  const translated = await size();
  expect(translated.width).toBeCloseTo(first.width, 1);
  expect(translated.height).toBeCloseTo(first.height, 1);
  expect(translated.y).toBeLessThan(0);
  const dot = project();
  dot.strokes = [{ id: 'only-dot', device: 'mouse', points: [[150, 100, 0.5, 0]] }];
  await load(page, dot);
  const tiny = await size();
  expect(tiny.width).toBeGreaterThan(0);
  expect(tiny.width).toBeLessThan(15);
  expect(tiny.height).toBeGreaterThan(0);
});

test('additional touches cannot overwrite a stroke and pointer release includes its endpoint', async ({
  page,
}) => {
  // Synthetic capture is unavailable, so stub capture only; exercise React's real event handlers.
  await page.getByRole('img', { name: /Signature drawing pad/ }).evaluate(element => {
    const svg = element as SVGSVGElement;
    svg.setPointerCapture = () => {};
    svg.hasPointerCapture = () => false;
  });
  const pad = page.getByRole('img', { name: /Signature drawing pad/ });
  const send = async (type: string, id: number, x: number, y: number, primary = true) =>
    pad.evaluate(
      (svg, event) => {
        const b = svg.getBoundingClientRect();
        const location = new DOMPoint(
          b.x + b.width * event.x,
          b.y + b.height * event.y,
        ).matrixTransform((svg as SVGSVGElement).getScreenCTM()!.inverse());
        svg.dispatchEvent(
          new PointerEvent(event.type, {
            bubbles: true,
            pointerId: event.id,
            isPrimary: event.primary,
            pointerType: 'touch',
            button: 0,
            buttons: event.type === 'pointerup' ? 0 : 1,
            clientX: b.x + b.width * event.x,
            clientY: b.y + b.height * event.y,
          }),
        );
        return { x: location.x, y: location.y };
      },
      { type, id, x, y, primary },
    );
  const first = await send('pointerdown', 1, 0.1, 0.5);
  await send('pointermove', 1, 0.2, 0.5);
  await send('pointerdown', 2, 0.8, 0.8, false);
  await send('pointermove', 2, 0.9, 0.8, false);
  await send('pointerup', 2, 0.9, 0.8, false);
  const last = await send('pointerup', 1, 0.4, 0.5);
  await expect(page.getByText(/1 stroke · 3 points/)).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save editable project' }).click();
  const saved = JSON.parse(await fs.readFile((await (await pending).path())!, 'utf8'));
  expect(saved.strokes[0].points[0][0]).toBeCloseTo(first.x, 3);
  expect(saved.strokes[0].points.at(-1)[0]).toBeCloseTo(last.x, 3);
});

test('reduced motion displays completed ink and mobile layout fits the viewport', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page);
  await expect(
    page.getByText('Reduced motion is enabled. Showing the completed signature.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeDisabled();
  await expect(page.getByTestId('signature-preview').locator('.still')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('light ink gets contrasting drawing and preview surfaces', async ({ page }) => {
  await load(page);
  await page.getByRole('button', { name: 'White ink' }).click();
  await expect(page.locator('.drawing-surface')).toHaveClass(/light-ink/);
  await expect(page.locator('.preview-surface')).toHaveClass(/dark-preview/);
  await expect(page.getByTestId('signature-preview').locator('svg')).toHaveAttribute(
    'fill',
    '#ffffff',
  );
  await page.getByRole('button', { name: 'Use light preview background' }).click();
  await expect(page.locator('.preview-surface')).not.toHaveClass(/dark-preview/);
});
