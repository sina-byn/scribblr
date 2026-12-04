import { test, expect } from '@playwright/test';
import { clipboard, copiedMarkup, load, previewSvg } from './helpers.ts';

// Inspect every rendered text node, including numeric outputs and anonymous button text.
// Bounding boxes also catch overflow hidden by the editor cards, not just page scrolling.
function auditText() {
  const text: { label: string; size: number; role: 'marker' | 'meta' | 'support' | 'body' }[] = [];
  const clipped: string[] = [];
  const walker = document.createTreeWalker(
    document.querySelector('.app-shell')!,
    NodeFilter.SHOW_TEXT,
  );
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const element = node.parentElement!;
    const label = node.textContent!.trim();
    if (!label || element.closest('svg, option, script, style, .sr-only, [hidden]')) continue;
    const style = getComputedStyle(element);
    if (style.visibility !== 'visible' || !element.getClientRects().length) continue;
    text.push({
      label,
      size: parseFloat(style.fontSize),
      role: element.closest(
        '.intro-label, .eyebrow, .pill, .preview-tag, .writing-guide, .how-it-works > div > span',
      )
        ? 'marker'
        : element.closest('.local-badge, .canvas-meta, .playback-time, .color-value, .site-footer')
          ? 'meta'
          : element.closest('.helper-text, .privacy-note, .export-caption')
            ? 'support'
            : 'body',
    });
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (!rect.width || !rect.height) continue;
      if (rect.left < -2 || rect.right > document.documentElement.clientWidth + 2)
        clipped.push(`${label}: outside viewport`);
      for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
        const bounds = ancestor.getBoundingClientRect();
        const css = getComputedStyle(ancestor);
        const paper = ancestor.matches('.drawing-surface');
        if (
          ((paper || /(hidden|clip|auto|scroll)/.test(css.overflowX)) &&
            (rect.left < bounds.left - 2 || rect.right > bounds.right + 2)) ||
          ((paper || /(hidden|clip|auto|scroll)/.test(css.overflowY)) &&
            (rect.top < bounds.top - 2 || rect.bottom > bounds.bottom + 2))
        )
          clipped.push(`${label}: clipped by ${ancestor.className}`);
      }
    }
  }
  const instructions = document.querySelector('.pad-placeholder:not(.has-ink) > p');
  if (instructions) {
    const bottom = instructions.getBoundingClientRect().bottom;
    const guide = document.querySelector('.writing-guide span')!.getBoundingClientRect();
    if (bottom > guide.top) clipped.push('Drawing instructions overlap the writing guide');
  }
  for (const selector of [
    '.field-label',
    '.crop-readout',
    '.site-header',
    '.canvas-toolbar',
    '.tool-actions',
    '.segmented-control',
    '.secondary-actions',
  ]) {
    for (const row of document.querySelectorAll(selector)) {
      const children = [...row.children].filter(child => child.getClientRects().length);
      for (let i = 0; i < children.length; i++)
        for (const other of children.slice(i + 1)) {
          const a = children[i].getBoundingClientRect();
          const b = other.getBoundingClientRect();
          if (
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          )
            clipped.push(`${selector}: overlapping children`);
        }
    }
  }
  return { text, clipped, scrollWidth: document.documentElement.scrollWidth, viewport: innerWidth };
}

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 390, 768, 1024, 1280, 1440]) {
    test(`${theme} theme has readable text and usable targets at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      await page.goto('/');
      await expect(page.locator('.app-shell')).toBeVisible();
      const empty = await page.evaluate(auditText);
      expect(empty.clipped).toEqual([]);
      expect(empty.scrollWidth).toBeLessThanOrEqual(empty.viewport);
      await load(page);
      const result = await page.evaluate(auditText);
      expect(result.clipped).toEqual([]);
      expect(result.scrollWidth).toBeLessThanOrEqual(result.viewport);
      const minimum = { marker: 12, meta: 13, support: 14, body: 16 };
      for (const { label, size, role } of [...empty.text, ...result.text])
        expect(size, `${role}: ${label}`).toBeGreaterThanOrEqual(minimum[role]);
      await expect(page.getByRole('combobox', { name: 'Site theme' })).toHaveCSS(
        'font-size',
        '16px',
      );

      const targets = await page
        .locator('button, select, input:not([type=file])')
        .evaluateAll(elements =>
          elements.map(element => {
            const rect = element.getBoundingClientRect();
            return {
              label: element.getAttribute('aria-label') || element.textContent?.trim(),
              width: rect.width,
              height: rect.height,
            };
          }),
        );
      for (const target of targets) {
        expect(target.width, target.label).toBeGreaterThanOrEqual(44);
        expect(target.height, target.label).toBeGreaterThanOrEqual(44);
      }
      const hierarchy = await page.evaluate(() => {
        const size = (selector: string) =>
          parseFloat(getComputedStyle(document.querySelector(selector)!).fontSize);
        const headings = [...document.querySelectorAll('h1, h2, h3')].map(element => {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          const lines = new Map<number, string[]>();
          let node: Node | null;
          while ((node = walker.nextNode())) {
            for (const word of node.textContent!.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(node, word.index);
              range.setEnd(node, word.index + word[0].length);
              const top = Math.round(range.getBoundingClientRect().top);
              lines.set(top, [...(lines.get(top) ?? []), word[0]]);
            }
          }
          return { text: element.textContent, lines: [...lines.values()] };
        });
        return {
          headings,
          marker: Math.max(
            ...[
              ...document.querySelectorAll(
                '.intro-label, .eyebrow, .pill, .preview-tag, .writing-guide span',
              ),
            ].map(element => parseFloat(getComputedStyle(element).fontSize)),
          ),
          label: size('.field-label'),
          panel: size('.section-heading h2'),
          title: size('.intro h1'),
        };
      });
      expect(hierarchy.marker).toBeLessThan(hierarchy.label);
      expect(hierarchy.panel).toBeGreaterThan(hierarchy.label);
      expect(hierarchy.title).toBeGreaterThan(hierarchy.panel);
      for (const heading of hierarchy.headings)
        if (heading.lines.length > 1)
          expect(heading.lines.at(-1)!.length, heading.text!).toBeGreaterThan(1);
    });
  }

  test(`${theme} theme supports 200% text enlargement and text-spacing overrides`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expect(page.locator('.app-shell')).toBeVisible();
    // Doubling the root size exercises text enlargement separately from full-page zoom.
    await page.addStyleTag({ content: ':root { font-size: 200%; }' });
    for (const width of [1280, 768, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const empty = await page.evaluate(auditText);
      expect(empty.clipped, `${width}px: empty editor`).toEqual([]);
      expect(empty.scrollWidth).toBeLessThanOrEqual(empty.viewport);
    }
    await expect(
      page.getByLabel('Pen size', { exact: true }).locator('..').locator('label'),
    ).toHaveCSS('font-size', '32px');
    const emptyPaper = await page.locator('.drawing-surface').boundingBox();
    await load(page);
    expect(await page.locator('.drawing-surface').boundingBox()).toEqual(emptyPaper);
    for (const width of [1280, 768, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const result = await page.evaluate(auditText);
      expect(result.clipped, `${width}px: loaded editor`).toEqual([]);
      expect(result.scrollWidth).toBeLessThanOrEqual(result.viewport);
    }
    await page.getByLabel('Pen size', { exact: true }).fill('12');
    await expect(
      page.locator('.range-field').filter({ hasText: 'Pen size' }).locator('output'),
    ).toHaveText('12 px');
    await expect(page.getByRole('button', { name: 'Download animated SVG' })).toBeEnabled();

    await page.addStyleTag({
      content: `
        :root { font-size: 100%; }
        * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
        p { margin-bottom: 2em !important; }
      `,
    });
    for (const width of [1280, 768, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const result = await page.evaluate(auditText);
      expect(result.clipped, `${width}px: user text spacing`).toEqual([]);
      expect(result.scrollWidth).toBeLessThanOrEqual(result.viewport);
    }
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    const empty = await page.evaluate(auditText);
    expect(empty.clipped, 'User text spacing: empty editor').toEqual([]);
  });

  test(`${theme} controls retain keyboard focus and work from enlarged click areas`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expect(page.locator('.app-shell')).toBeVisible();
    await load(page);
    await clipboard(page);
    const white = page.getByRole('button', { name: 'White ink', exact: true });
    await white.focus();
    await expect(white).toBeFocused();
    await expect(white).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Space');
    await expect(previewSvg(page)).toHaveAttribute('fill', '#ffffff');
    await page
      .getByRole('button', { name: 'Graphite ink', exact: true })
      .click({ position: { x: 2, y: 2 } });
    await expect(previewSvg(page)).toHaveAttribute('fill', '#222522');

    const pen = page.getByLabel('Pen size', { exact: true });
    await pen.focus();
    await page.keyboard.press('ArrowRight');
    await expect(pen).toHaveValue('10.5');
    await expect(pen).toHaveCSS('outline-style', 'solid');
    await pen.click({ position: { x: 20, y: 3 } });
    await expect(pen).not.toHaveValue('10.5');

    const loop = page.getByRole('checkbox', { name: 'Keep it looping' });
    await loop.focus();
    await expect(page.locator('.toggle-track')).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Space');
    await expect(loop).not.toBeChecked();
    await page.locator('.toggle-field').click({ position: { x: 2, y: 2 } });
    await expect(loop).toBeChecked();

    await page.getByRole('button', { name: 'Copy SVG', exact: true }).focus();
    await page.keyboard.press('Enter');
    expect(await copiedMarkup(page)).toContain('<svg');
    await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeFocused();
  });

  test(`${theme} control states and focus indicators have sufficient contrast`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    await expect(page.locator('.app-shell')).toBeVisible();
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
      const contrast = (a: string, b: string) => {
        const x = luminance(a),
          y = luminance(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      };
      const background = (element: Element | null): string => {
        while (element) {
          const color = getComputedStyle(element).backgroundColor;
          if (color !== 'rgba(0, 0, 0, 0)') return color;
          element = element.parentElement;
        }
        throw new Error('Missing opaque background');
      };
      const track = document.querySelector('.toggle-track')!;
      const trackColor = getComputedStyle(track).backgroundColor;
      const selected = document.querySelector('.segmented-control [aria-pressed=true]')!;
      const swatch = document.querySelector('.color-swatch.selected .swatch-color')!;
      const focus = document.activeElement!;
      const checks = [
        { name: 'toggle track', a: trackColor, b: background(track.parentElement) },
        {
          name: 'toggle thumb',
          a: getComputedStyle(track, '::before').backgroundColor,
          b: trackColor,
        },
        {
          name: 'timing selection',
          a: getComputedStyle(selected).boxShadow.match(/rgba?\([^)]+\)/)![0],
          b: background(selected),
        },
        {
          name: 'ink selection',
          a: getComputedStyle(swatch).outlineColor,
          b: background(swatch.parentElement),
        },
        {
          name: 'ink check',
          a: getComputedStyle(swatch.querySelector('svg')!).stroke,
          b: background(swatch),
        },
        {
          name: 'keyboard focus',
          a: getComputedStyle(focus).outlineColor,
          b: background(focus.parentElement),
        },
      ];
      for (const icon of document.querySelectorAll('.icon-button:not(:disabled) svg'))
        checks.push({
          name: icon.parentElement!.getAttribute('aria-label')!,
          a: getComputedStyle(icon).stroke,
          b: background(icon.parentElement),
        });
      return checks.map(({ name, a, b }) => ({ name, ratio: contrast(a, b) }));
    };
    for (const checked of [false, true]) {
      await page.getByRole('checkbox', { name: 'Keep it looping' }).setChecked(checked);
      for (const ink of ['Graphite ink', 'White ink']) {
        await page.getByRole('button', { name: ink, exact: true }).click();
        await page.getByLabel('Pen size', { exact: true }).focus();
        for (const { name, ratio } of await page.evaluate(measure))
          expect(ratio, `${ink}, looping=${checked}: ${name}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
}
