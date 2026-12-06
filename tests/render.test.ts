import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

let vite: ViteDevServer;
let render: () => string;

before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false }, logLevel: 'error' });
  ({ render } = await vite.ssrLoadModule('/src/entry-server.tsx'));
});

after(async () => {
  await vite?.close();
});

test('the editor renders in Node without a browser or stored preferences', () => {
  assert.equal(typeof window, 'undefined');
  assert.equal(typeof document, 'undefined');
  const html = render();
  assert.match(html, /A signature with/);
  assert.match(html, /Draw your signature with a mouse, touch, or pen/);
  assert.match(html, /https:\/\/github.com\/sina-byn\/scribblr/);
  assert.match(html, /value="system" selected=""/);
  assert.doesNotMatch(html, /Reduced motion is enabled/);
});

test('independent server renders start with the same empty editor', () => {
  const first = render();
  const second = render();
  assert.equal(first, second);
  assert.match(first, /Ready when you are/);
  assert.doesNotMatch(first, /data-testid="signature-preview"/);
});
