import { test as base, expect } from '@playwright/test';
import {
  clipboard,
  copiedMarkup,
  downloadSvg,
  inkBox,
  installPointerHarness,
  load,
  pointer,
  previewSvg,
  project,
  rasterize,
  savedProject,
} from './helpers.ts';

const test = base.extend<{ browserErrors: void }>({
  browserErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await use();
      expect(errors, 'Unexpected browser errors').toEqual([]);
    },
    { auto: true },
  ],
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('copy exports current settings with fresh identifiers and resets its copied state after editing', async ({
  page,
}) => {
  await clipboard(page);
  await expect(page.getByRole('button', { name: 'Copy SVG', exact: true })).toBeDisabled();
  await load(page);
  await page.getByRole('button', { name: 'Copy SVG', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  const first = await copiedMarkup(page);
  await page.getByRole('button', { name: 'Forest ink' }).click();
  await page.getByLabel('Drawing duration', { exact: true }).fill('1400');
  await expect(page.getByRole('button', { name: 'Copy SVG', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Copy SVG', exact: true }).click();
  const second = await copiedMarkup(page);
  const result = await page.evaluate(
    ({ first, second }) => {
      const a = new DOMParser().parseFromString(first, 'image/svg+xml');
      const b = new DOMParser().parseFromString(second, 'image/svg+xml');
      const ids = (doc: Document) => [...doc.querySelectorAll('[id]')].map(element => element.id);
      return {
        valid: !a.querySelector('parsererror') && !b.querySelector('parsererror'),
        a: ids(a),
        b: ids(b),
        fill: b.documentElement.getAttribute('fill'),
        duration: b.querySelector('animate')?.getAttribute('dur'),
        viewBox: b.documentElement.getAttribute('viewBox'),
      };
    },
    { first, second },
  );
  expect(result.valid).toBe(true);
  expect(result.a.every(id => !result.b.includes(id))).toBe(true);
  expect(result.fill).toBe('#305749');
  expect(result.duration).toBe('2400ms');
  expect(result.viewBox).toBe(await previewSvg(page).getAttribute('viewBox'));
});

for (const mode of ['denied', 'missing'] as const) {
  test(`clipboard ${mode} reports a useful failure without changing the signature`, async ({
    page,
  }) => {
    await clipboard(page, mode);
    await load(page);
    const before = await savedProject(page);
    const viewBox = await previewSvg(page).getAttribute('viewBox');
    await page.getByRole('button', { name: 'Copy SVG', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Clipboard access is unavailable. Download the SVG instead.',
    );
    await expect(page.getByRole('button', { name: 'Copy SVG', exact: true })).toBeVisible();
    expect(await previewSvg(page).getAttribute('viewBox')).toBe(viewBox);
    expect(await savedProject(page)).toEqual(before);
  });
}

for (const type of ['pointercancel', 'lostpointercapture']) {
  test(`${type} commits the active stroke once and permits the next gesture`, async ({ page }) => {
    await installPointerHarness(page);
    await pointer(page, { type: 'pointerdown', id: 1, x: 0.1, y: 0.4 });
    const end = await pointer(page, { type: 'pointermove', id: 1, x: 0.3, y: 0.4 });
    await pointer(page, { type: 'pointerdown', id: 2, x: 0.8, y: 0.9, primary: false });
    await pointer(page, { type, id: 2, x: 0.9, y: 0.9, primary: false });
    await expect(page.locator('.drawing-pad > g > path')).toHaveCount(0);
    await expect(page.locator('.drawing-pad > path')).toHaveCount(1);
    await pointer(page, { type, id: 1, x: 0.9, y: 0.9 });
    await pointer(page, { type: 'pointerup', id: 1, x: 0.95, y: 0.95 });
    await pointer(page, { type: 'pointermove', id: 1, x: 0.95, y: 0.95 });
    await pointer(page, { type: 'pointerup', id: 2, x: 0.9, y: 0.9, primary: false });
    await expect(page.locator('.drawing-pad > g > path')).toHaveCount(1);
    await expect(page.locator('.drawing-pad > path')).toHaveCount(0);
    await pointer(page, { type: 'pointerdown', id: 3, x: 0.4, y: 0.5 });
    await pointer(page, { type: 'pointermove', id: 3, x: 0.5, y: 0.5 });
    await pointer(page, { type: 'pointerup', id: 3, x: 0.6, y: 0.5 });
    const document = await savedProject(page);
    expect(document.strokes).toHaveLength(2);
    expect(document.strokes[0].points).toHaveLength(2);
    expect(document.strokes[0].points.at(-1)![0]).toBeCloseTo(end.x, 3);
    const times = document.strokes.flatMap(stroke => stroke.points.map(point => point[3]));
    expect(times.every((time, i) => !i || time >= times[i - 1])).toBe(true);
  });
}

test('real native capture loss completes the stroke without appending hover movements', async ({
  page,
}) => {
  const pad = page.getByRole('img', { name: /Signature drawing pad/ });
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.4, { steps: 4 });
  const released = await pad.evaluate(element => {
    const svg = element as SVGSVGElement;
    // The primary mouse pointer has ID 1 in Chromium and Firefox, but not necessarily WebKit.
    for (let id = 0; id < 20; id++)
      if (svg.hasPointerCapture(id)) {
        svg.releasePointerCapture(id);
        return true;
      }
    return false;
  });
  expect(released).toBe(true);
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8);
  await page.mouse.up();
  await expect(page.locator('.drawing-pad > g > path')).toHaveCount(1);
  await expect(page.locator('.drawing-pad > path')).toHaveCount(0);
  const before = await savedProject(page);
  expect(before.strokes).toHaveLength(1);
  await pad.scrollIntoViewIfNeeded();
  const nextBox = (await pad.boundingBox())!;
  await page.mouse.move(nextBox.x + nextBox.width * 0.5, nextBox.y + nextBox.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(nextBox.x + nextBox.width * 0.65, nextBox.y + nextBox.height * 0.5);
  await page.mouse.up();
  const after = await savedProject(page);
  expect(after.strokes).toHaveLength(2);
  expect(after.strokes[0]).toEqual(before.strokes[0]);
});

test('pen input retains stationary pressure changes, zero pressure, timing, and the release endpoint', async ({
  page,
}) => {
  await installPointerHarness(page);
  await pointer(page, {
    type: 'pointerdown',
    id: 1,
    x: 0.2,
    y: 0.5,
    device: 'pen',
    pressure: 0,
    time: 1000,
  });
  await pointer(page, {
    type: 'pointermove',
    id: 1,
    x: 0.2,
    y: 0.5,
    device: 'pen',
    pressure: 0.8,
    time: 1010,
  });
  await pointer(page, {
    type: 'pointermove',
    id: 1,
    x: 0.3,
    y: 0.5,
    device: 'pen',
    pressure: 0.3,
    time: 1020,
  });
  const end = await pointer(page, {
    type: 'pointerup',
    id: 1,
    x: 0.4,
    y: 0.5,
    device: 'pen',
    pressure: 0,
    time: 1030,
  });
  const saved = await savedProject(page);
  expect(saved.strokes[0].device).toBe('pen');
  const points = saved.strokes[0].points;
  expect(points).toHaveLength(4);
  for (const [i, pressure] of [0, 0.8, 0.3, 0].entries())
    expect(points[i][2]).toBeCloseTo(pressure, 5);
  expect(points.map(point => point[3])).toEqual([0, 10, 20, 30]);
  expect(points.at(-1)![0]).toBeCloseTo(end.x, 3);
});

test('two inline SVG exports isolate identifiers, clip paths, styles, and playback', async ({
  page,
}) => {
  await load(page);
  const first = await downloadSvg(page);
  const value = project();
  value.ink.color = '#9b4e3c';
  value.ink.size = 24;
  value.playback.duration = 1500;
  value.strokes.forEach(stroke =>
    stroke.points.forEach(point => {
      point[0] += 400;
      point[1] -= 300;
    }),
  );
  await load(page, value);
  const second = await downloadSvg(page);
  const result = await page.evaluate(
    ({ first, second }) => {
      const stage = document.createElement('div');
      stage.id = 'inline-export-check';
      stage.innerHTML = first + second;
      document.body.append(stage);
      const roots = [...stage.children] as SVGSVGElement[];
      roots.forEach(root => root.pauseAnimations());
      const ids = [...stage.querySelectorAll('[id]')].map(element => element.id);
      const ownedClips = roots.every(root =>
        [...root.querySelectorAll('[clip-path]')].every(element => {
          const id = element.getAttribute('clip-path')!.slice(5, -1);
          return document.getElementById(id)?.closest('svg') === root;
        }),
      );
      roots[0].setCurrentTime(0.1);
      roots[1].setCurrentTime(1.6);
      const firstPath = roots[0].querySelector('.moving path') as SVGPathElement;
      const before = firstPath.getTotalLength();
      const otherTime = roots[1].getCurrentTime();
      const otherLength = (
        roots[1].querySelector('.moving path') as SVGPathElement
      ).getTotalLength();
      roots[0].setCurrentTime(2);
      return {
        uniqueIds: ids.length === new Set(ids).size,
        ownedClips,
        fills: roots.map(root => getComputedStyle(root).fill),
        still: roots.map(root => getComputedStyle(root.querySelector('.still')!).display),
        durations: roots.map(root => root.querySelector('animate')!.getAttribute('dur')),
        firstGrew: firstPath.getTotalLength() > before,
        otherUnchanged:
          roots[1].getCurrentTime() === otherTime &&
          (roots[1].querySelector('.moving path') as SVGPathElement).getTotalLength() ===
            otherLength,
      };
    },
    { first, second },
  );
  expect(result.uniqueIds).toBe(true);
  expect(result.ownedClips).toBe(true);
  expect(result.fills).toEqual(['rgb(34, 37, 34)', 'rgb(155, 78, 60)']);
  expect(result.still).toEqual(['none', 'none']);
  expect(result.durations).toEqual(['4500ms', '2500ms']);
  expect(result.firstGrew).toBe(true);
  expect(result.otherUnchanged).toBe(true);
});

test('crop updates after undo, redo, clear, and replacement imports', async ({ page }) => {
  await load(page);
  const original = await inkBox(page);
  await page.getByRole('button', { name: 'Undo last stroke' }).click();
  const undone = await inkBox(page);
  expect(undone.view.width).toBeLessThan(original.view.width);
  await page.getByRole('button', { name: 'Redo last stroke' }).click();
  expect((await inkBox(page)).view).toEqual(original.view);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByTestId('signature-preview')).toHaveCount(0);
  await expect(page.getByTestId('export-dimensions')).toHaveText('— × —');
  await expect(page.getByRole('button', { name: 'Download animated SVG' })).toBeDisabled();
  const value = project();
  value.ink.size = 24;
  value.padding = 8;
  value.strokes.forEach(stroke =>
    stroke.points.forEach(point => {
      point[0] -= 500;
      point[1] -= 500;
    }),
  );
  await load(page, value);
  const replaced = await inkBox(page);
  expect(replaced.view.x).toBeLessThan(0);
  expect(replaced.view.y).toBeLessThan(0);
  expect(replaced.ink.x - replaced.view.x).toBeCloseTo(8, 1);
  expect(replaced.ink.y - replaced.view.y).toBeCloseTo(8, 1);
  expect(replaced.view.width - replaced.ink.width).toBeCloseTo(16, 1);
  expect(replaced.view.height - replaced.ink.height).toBeCloseTo(16, 1);
});

test('zero-padding exports rasterize without surrounding canvas at multiple display sizes', async ({
  page,
}) => {
  const value = project();
  value.ink.size = 24;
  value.strokes.forEach(stroke =>
    stroke.points.forEach(point => {
      point[0] -= 500;
      point[1] -= 300;
    }),
  );
  await load(page, value);
  const staticSvg = await downloadSvg(page, false);
  const animated = await downloadSvg(page);
  const boxes = await page.evaluate(
    markups =>
      markups.map(markup => {
        const root = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
        return {
          view: root.getAttribute('viewBox'),
          width: root.getAttribute('width'),
          height: root.getAttribute('height'),
        };
      }),
    [staticSvg, animated],
  );
  expect(boxes[0]).toEqual(boxes[1]);
  const [samples] = await rasterize(page, [staticSvg], [90, 320, 640]);
  for (const image of samples) {
    expect(image.left).toBeLessThanOrEqual(2);
    expect(image.top).toBeLessThanOrEqual(2);
    expect(image.width - 1 - image.right).toBeLessThanOrEqual(2);
    expect(image.height - 1 - image.bottom).toBeLessThanOrEqual(2);
  }
});

test('pause freezes the SVG clock and resume continues without restarting', async ({ page }) => {
  await load(page);
  const svg = previewSvg(page);
  await expect
    .poll(() => svg.evaluate(svg => (svg as SVGSVGElement).getCurrentTime()))
    .toBeGreaterThan(0.15);
  await page.getByRole('button', { name: 'Pause preview' }).click();
  const paused = await svg.evaluate(async svg => {
    const root = svg as SVGSVGElement;
    const before = root.getCurrentTime();
    await new Promise(resolve => window.setTimeout(resolve, 200));
    return { before, after: root.getCurrentTime(), paused: root.animationsPaused() };
  });
  expect(paused.paused).toBe(true);
  expect(paused.after).toBeCloseTo(paused.before, 3);
  await page.getByRole('button', { name: 'Play preview' }).click();
  await expect
    .poll(() => svg.evaluate(svg => (svg as SVGSVGElement).getCurrentTime()))
    .toBeGreaterThan(paused.after + 0.1);
});

test('looping returns to the beginning after the completed hold', async ({ page }) => {
  const value = project();
  value.playback.duration = 1000;
  value.playback.pause = 200;
  await load(page, value);
  const result = await previewSvg(page).evaluate(svg => {
    const root = svg as SVGSVGElement;
    root.pauseAnimations();
    const paths = [...root.querySelectorAll('.moving path')] as SVGPathElement[];
    root.setCurrentTime(1.1);
    const completed = paths.map(path => path.getTotalLength());
    root.setCurrentTime(1.25);
    return { completed, restarted: paths.map(path => path.getTotalLength()) };
  });
  expect(result.restarted[0]).toBeLessThan(result.completed[0]);
  expect(result.restarted[1]).toBe(0);
});

test('a non-looping preview stops on the completed signature and can replay', async ({ page }) => {
  const value = project();
  value.playback.duration = 500;
  value.playback.pause = 100;
  value.playback.loop = false;
  await load(page, value);
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible();
  const completed = await previewSvg(page).evaluate(svg => {
    const root = svg as SVGSVGElement;
    return {
      paused: root.animationsPaused(),
      current: root.getCurrentTime(),
      lengths: [...root.querySelectorAll('.moving path')].map(path =>
        (path as SVGPathElement).getTotalLength(),
      ),
      final: [...root.querySelectorAll('clipPath path')].map(path =>
        (path as SVGPathElement).getTotalLength(),
      ),
    };
  });
  expect(completed.paused).toBe(true);
  expect(completed.current).toBeGreaterThanOrEqual(0.6);
  completed.lengths.forEach((length, i) => expect(length).toBeCloseTo(completed.final[i], 2));
  await page.getByRole('button', { name: 'Replay signature' }).click();
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible();
});

test('an animated export shows completed ink under reduced motion', async ({
  page,
  browserName,
  playwright,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await load(page);
  const animated = await downloadSvg(page);
  const still = await downloadSvg(page, false);
  await page.route('**/reduced-signature.svg', route =>
    route.fulfill({ contentType: 'image/svg+xml', body: animated }),
  );
  await page.route('**/static-signature.svg', route =>
    route.fulfill({ contentType: 'image/svg+xml', body: still }),
  );
  await page.goto('/reduced-signature.svg');
  await expect(page.locator('.moving')).toHaveCSS('display', 'none');
  await expect(page.locator('.still')).toHaveCSS('display', 'inline');
  const completed = await page.locator('svg').screenshot();
  await page.goto('/static-signature.svg');
  expect(await page.locator('svg').screenshot()).toEqual(completed);

  // Page media emulation does not reach SVG image subdocuments. Exercise an actual
  // <img> with Chromium's native browser preference as well as every engine's SVG CSS.
  if (browserName === 'chromium') {
    const native = await playwright.chromium.launch({
      channel: 'chromium',
      args: ['--force-prefers-reduced-motion'],
    });
    try {
      const imagePage = await native.newPage({ reducedMotion: 'reduce' });
      const [a, b] = await rasterize(imagePage, [animated, still], [320]);
      expect(a[0].right).toBeGreaterThan(a[0].left);
      expect(a[0].png).toBe(b[0].png);
    } finally {
      await native.close();
    }
  }
});
