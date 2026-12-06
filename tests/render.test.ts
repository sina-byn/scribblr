import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

let vite: ViteDevServer;
let App: Parameters<typeof createElement>[0];

before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, logLevel: 'error' });
  App = (await vite.ssrLoadModule('/src/App.tsx')).default;
});

after(async () => {
  await vite?.close();
});

test('the editor renders in Node without a browser or stored preferences', () => {
  assert.equal(typeof window, 'undefined');
  assert.equal(typeof document, 'undefined');
  const html = renderToString(createElement(App));
  assert.match(html, /A signature with/);
  assert.match(html, /Draw your signature with a mouse, touch, or pen/);
  assert.match(html, /https:\/\/github.com\/sina-byn\/scribblr/);
  assert.match(html, /value="system" selected=""/);
  assert.doesNotMatch(html, /Reduced motion is enabled/);
});

test('independent server renders start with the same empty editor', () => {
  const first = renderToString(createElement(App));
  const second = renderToString(createElement(App));
  assert.equal(first, second);
  assert.match(first, /Ready when you are/);
  assert.doesNotMatch(first, /data-testid="signature-preview"/);
});
