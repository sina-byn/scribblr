import { test, expect } from '@playwright/test';
import { load, previewSvg } from './helpers.ts';

test('HTTP responses contain the page before JavaScript runs', async ({ request }) => {
  const response = await request.get('/');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
  const html = await response.text();
  expect(html).toContain('<div id="root"><div class="app-shell">');
  expect(html).toContain('A signature with');
  expect(html).toContain('Draw your signature with a mouse, touch, or pen.');
  expect(html).toContain('https://github.com/sina-byn/scribblr');
  expect(html).not.toContain('<!--app-html-->');
  const head = await request.head('/');
  expect(head.status()).toBe(200);
  expect(await head.text()).toBe('');
});

test('the page remains readable with JavaScript disabled', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 900 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Draw your signature with a mouse, touch, or pen.')).toBeVisible();
    await expect(page.locator('.javascript-note')).toBeVisible();
    await expect(page.locator('.javascript-note')).toHaveText(
      'Enable JavaScript to draw, preview, and export your signature.',
    );
    await expect(page.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute(
      'href',
      'https://github.com/sina-byn/scribblr',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  } finally {
    await context.close();
  }
});

for (const scenario of [
  { stored: null, os: 'dark', theme: 'dark', preference: 'system', motion: 'reduce' },
  { stored: 'light', os: 'dark', theme: 'light', preference: 'light', motion: 'no-preference' },
  { stored: 'dark', os: 'light', theme: 'dark', preference: 'dark', motion: 'reduce' },
  { stored: 'invalid', os: 'light', theme: 'light', preference: 'system', motion: 'no-preference' },
] as const) {
  test(`hydration preserves the page for ${scenario.stored ?? 'system'} theme and ${scenario.motion} motion`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.emulateMedia({ colorScheme: scenario.os, reducedMotion: scenario.motion });
    await page.addInitScript(stored => {
      if (stored !== null) localStorage.setItem('scribblr-theme', stored);
      const state = window as Window & { initialSSRRoot?: Element };
      const observer = new MutationObserver(() => {
        const root = document.querySelector('#root > .app-shell');
        if (root) {
          state.initialSSRRoot = root;
          observer.disconnect();
        }
      });
      observer.observe(document, { childList: true, subtree: true });
    }, scenario.stored);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', scenario.theme);
    await expect(page.getByRole('combobox', { name: 'Site theme' })).toHaveValue(
      scenario.preference,
    );
    await load(page);
    await expect(previewSvg(page)).toBeVisible();
    if (scenario.motion === 'reduce')
      await expect(page.getByRole('button', { name: 'Replay signature' })).toBeDisabled();
    expect(
      await page.evaluate(
        () =>
          (window as Window & { initialSSRRoot?: Element }).initialSSRRoot ===
          document.querySelector('#root > .app-shell'),
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('unknown URLs and missing assets return real errors', async ({ request }) => {
  for (const path of ['/missing-page', '/assets/missing.js']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(response.headers()['x-robots-tag']).toBe('noindex');
    expect(await response.text()).not.toContain('class="app-shell"');
  }
  for (const path of ['/index.html', '/index.html/', '/index%2Ehtml']) {
    const redirect = await request.get(path, { maxRedirects: 0 });
    expect(redirect.status(), path).toBe(308);
    expect(redirect.headers().location).toBe('/');
  }
  const post = await request.post('/');
  expect(post.status()).toBe(405);
  expect(post.headers().allow).toBe('GET, HEAD');
});
