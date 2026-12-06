import { test, expect } from '@playwright/test';
import { load, previewSvg } from './helpers.ts';

test('indexing metadata is present in the HTTP response and agrees with discovery files', async ({
  page,
  request,
}, info) => {
  const response = await request.get('/?utm_source=test', {
    headers: { 'x-forwarded-host': 'untrusted.example', 'x-forwarded-proto': 'http' },
  });
  const metadata = await page.evaluate(
    html => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const content = (name: string) =>
        doc.querySelector(`meta[name="${name}"]`)?.getAttribute('content');
      return {
        title: doc.title,
        description: content('description'),
        robots: content('robots'),
        canonical: [...doc.querySelectorAll('link[rel=canonical]')].map(link =>
          link.getAttribute('href'),
        ),
        image: doc.querySelector('meta[property="og:image"]')?.getAttribute('content'),
        structured: doc.querySelector('script[type="application/ld+json"]')?.textContent,
        assets: [...doc.querySelectorAll('script[src], link[rel=stylesheet]')].map(
          element => element.getAttribute('src') || element.getAttribute('href')!,
        ),
      };
    },
    await response.text(),
  );
  expect(metadata.title).toBe('Animated SVG Signature Generator — Scribblr');
  expect(metadata.description).toContain('Draw a handwritten signature online');
  expect(metadata.canonical.length).toBeLessThanOrEqual(1);
  if (info.config.metadata.indexable)
    expect(metadata.robots).toBe('index, follow, max-image-preview:large');
  const discovery = await request.get('/robots.txt');
  expect(discovery.status()).toBe(200);
  const xml = await request.get('/sitemap.xml');
  if (metadata.robots?.startsWith('index,')) {
    expect(response.headers()['x-robots-tag']).toBeUndefined();
    expect(metadata.canonical).toHaveLength(1);
    if (info.config.metadata.siteUrl)
      expect(metadata.canonical[0]).toBe(info.config.metadata.siteUrl);
    expect(metadata.canonical[0]).not.toContain('untrusted.example');
    expect(metadata.canonical[0]).not.toContain('utm_source');
    expect(await discovery.text()).toContain(`Sitemap: ${metadata.canonical[0]}sitemap.xml`);
    expect(xml.status()).toBe(200);
    expect(xml.headers()['content-type']).toContain('application/xml');
    expect(await xml.text()).toContain(`<loc>${metadata.canonical[0]}</loc>`);
    expect(JSON.parse(metadata.structured!).url).toBe(metadata.canonical[0]);
    const image = await request.get(new URL(metadata.image!).pathname);
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toBe('image/png');
  } else {
    expect(metadata.robots).toBe('noindex, follow');
    expect(response.headers()['x-robots-tag']).toBe('noindex');
    expect(await discovery.text()).toContain('Disallow: /');
    expect(xml.status()).toBe(404);
  }
  expect(metadata.assets.length).toBeGreaterThanOrEqual(2);
  for (const path of metadata.assets) {
    const asset = await request.get(path);
    expect(asset.status(), path).toBe(200);
    expect(asset.headers()['content-type']).not.toContain('text/html');
    if (info.config.metadata.serverMode === 'production')
      expect(asset.headers()['cache-control']).toContain('immutable');
  }
});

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
  expect(html).not.toContain('<!--page-head-->');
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

test('production responses do not expose source files or server bundles', async ({
  request,
}, info) => {
  test.skip(info.config.metadata.serverMode !== 'production', 'Production asset boundary.');
  for (const path of ['/src/App.tsx', '/server/app.ts', '/dist/server/entry-server.js', '/.env']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(response.headers()['x-robots-tag']).toBe('noindex');
  }
});
