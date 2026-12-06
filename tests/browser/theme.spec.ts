import { test, expect } from '@playwright/test';
import { downloadSvg, load, previewSvg, project, savedProject } from './helpers.ts';

test('system theme follows the OS and explicit choices override it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const root = page.locator('html');
  const picker = page.getByRole('combobox', { name: 'Site theme' });
  await expect(picker).toHaveValue('system');
  await expect(root).toHaveAttribute('data-theme', 'light');
  await expect(root).toHaveCSS('color-scheme', 'light');

  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#080808');

  await picker.selectOption('light');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#fafafa');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'light');

  await picker.selectOption('system');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('scribblr-theme'))).toBeNull();
});

test('saved themes survive reloads and synchronize between tabs', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const other = await context.newPage();
  await other.emulateMedia({ colorScheme: 'light' });
  await other.goto('/');

  await page.getByRole('combobox', { name: 'Site theme' }).selectOption('dark');
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(other.getByRole('combobox', { name: 'Site theme' })).toHaveValue('dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('combobox', { name: 'Site theme' })).toHaveValue('dark');

  await page.getByRole('combobox', { name: 'Site theme' }).selectOption('system');
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(other.getByRole('combobox', { name: 'Site theme' })).toHaveValue('system');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

for (const stored of ['dark', 'light', 'invalid']) {
  test(`initial theme works before React loads with a stored ${stored} preference`, async ({
    page,
  }) => {
    const theme = stored === 'light' ? 'light' : 'dark';
    await page.emulateMedia({ colorScheme: stored === 'dark' ? 'light' : 'dark' });
    await page.addInitScript(value => localStorage.setItem('scribblr-theme', value), stored);
    await page.route('**/*', route =>
      route.request().resourceType() === 'script' ? route.abort() : route.continue(),
    );
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme-preference',
      stored === 'invalid' ? 'system' : stored,
    );
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      theme === 'dark' ? '#080808' : '#fafafa',
    );
    await expect(page.locator('#root h1')).toHaveText('A signature witha life of its own.');
  });
}

test('theme selection works when browser storage is blocked', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage is blocked', 'SecurityError');
      },
    });
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('combobox', { name: 'Site theme' }).selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('combobox', { name: 'Site theme' }).selectOption('system');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(errors).toEqual([]);
});

test('theme changes retain project data, paused playback, ink contrast, and export geometry', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto('/');
  const value = project();
  await load(page, value);
  await page.getByRole('button', { name: 'Pause preview' }).click();
  const before = await previewSvg(page).evaluate(svg => ({
    markup: svg.outerHTML,
    time: (svg as SVGSVGElement).getCurrentTime(),
  }));
  const beforeExport = await downloadSvg(page, false);

  await page.getByRole('combobox', { name: 'Site theme' }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await savedProject(page)).toEqual(value);
  expect(await previewSvg(page).evaluate(svg => svg.outerHTML)).toBe(before.markup);
  expect(await previewSvg(page).evaluate(svg => (svg as SVGSVGElement).getCurrentTime())).toBe(
    before.time,
  );
  expect(await previewSvg(page).evaluate(svg => (svg as SVGSVGElement).animationsPaused())).toBe(
    true,
  );
  const afterExport = await downloadSvg(page, false);
  expect(afterExport.replaceAll(/scribblr-[\da-f-]+/g, 'signature')).toBe(
    beforeExport.replaceAll(/scribblr-[\da-f-]+/g, 'signature'),
  );

  await page.getByRole('button', { name: 'White ink' }).click();
  await expect(page.locator('.drawing-surface')).toHaveClass(/light-ink/);
  await expect(page.locator('.preview-surface')).toHaveClass(/dark-preview/);
  await page.getByRole('button', { name: 'Use light preview background' }).click();
  await page.getByRole('combobox', { name: 'Site theme' }).selectOption('light');
  await expect(page.locator('.preview-surface')).not.toHaveClass(/dark-preview/);
  await expect(previewSvg(page)).toHaveAttribute('fill', '#ffffff');
  expect((await savedProject(page)).ink.color).toBe('#ffffff');
});

test('theme picker supports keyboard input and fits mobile screens', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  const picker = page.getByRole('combobox', { name: 'Site theme' });
  await picker.focus();
  await expect(picker).toBeFocused();
  await expect(page.locator('.theme-picker')).toHaveCSS('outline-style', 'solid');
  await picker.press('ArrowDown');
  await picker.press('Enter');
  await expect(picker).toHaveValue('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('button', { name: 'Open project', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const paper = (await page.locator('.drawing-surface').boundingBox())!;
  const card = (await page.locator('.drawing-section').boundingBox())!;
  expect(paper.x).toBeGreaterThanOrEqual(card.x);
  expect(paper.x + paper.width).toBeLessThanOrEqual(card.x + card.width);
});

for (const theme of ['light', 'dark']) {
  test(`${theme} theme maintains readable interface contrast`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('combobox', { name: 'Site theme' }).selectOption(theme);
    await load(page);
    const measure = () => {
      const luminance = (color: string) => {
        const [r, g, b] = color
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(value => {
            const c = Number(value) / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
        return r * 0.2126 + g * 0.7152 + b * 0.0722;
      };
      const ratio = (foreground: string, background: string) => {
        const a = luminance(foreground);
        const b = luminance(background);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const labels = [
        '.intro > p',
        '.intro-label',
        '.eyebrow',
        '.pill',
        '.theme-picker select',
        '.settings-group h3',
        '.field-label',
        '.field-label output',
        '.color-value',
        '.segmented-control button',
        '.toggle-field',
        '.helper-text',
        '.crop-readout',
        '.crop-readout strong',
        '.primary-button',
        '.secondary-actions button',
        '.export-caption',
        '.save-project',
        '.canvas-meta',
        '.clear-button',
        '.playback-time',
        '.playback-time > span',
        '.privacy-note',
        '.how-it-works strong',
        '.how-it-works > div > p',
        '.site-footer',
        '.site-footer > span:last-child',
        '.feedback',
        '.writing-guide span',
        '.preview-tag',
      ].flatMap(selector =>
        [...document.querySelectorAll(selector)].map(element => {
          let background: Element | null = element;
          while (background && getComputedStyle(background).backgroundColor === 'rgba(0, 0, 0, 0)')
            background = background.parentElement;
          return {
            selector,
            ratio: ratio(
              getComputedStyle(element).color,
              getComputedStyle(background!).backgroundColor,
            ),
          };
        }),
      );
      const ink = [
        ['.drawing-pad > g', '.drawing-surface'],
        ['.signature-preview > svg', '.preview-surface'],
      ].map(([selector, surface]) => ({
        selector,
        ratio: ratio(
          getComputedStyle(document.querySelector(selector)!).fill,
          getComputedStyle(document.querySelector(surface)!).backgroundColor,
        ),
      }));
      return [...labels, ...ink];
    };
    for (const [ink, fill] of [
      ['Graphite ink', '#222522'],
      ['White ink', '#ffffff'],
    ]) {
      await page.getByRole('button', { name: ink, exact: true }).click();
      await expect(previewSvg(page)).toHaveAttribute('fill', fill);
      for (const { selector, ratio } of await page.evaluate(measure))
        expect(ratio, `${ink}: ${selector}`).toBeGreaterThanOrEqual(4.5);
    }
  });
}
