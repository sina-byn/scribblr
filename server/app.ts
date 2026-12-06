import { readFile } from 'node:fs/promises';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import sirv from 'sirv';
import type { ViteDevServer } from 'vite';
import { configureSite, renderHead, robots, sitemap } from './seo.ts';

type Options = { production?: boolean; httpServer?: Server; siteUrl?: string; indexing?: string };

export async function createApp({
  production = false,
  httpServer,
  siteUrl = process.env.SITE_URL,
  indexing = process.env.INDEXING,
}: Options = {}) {
  const site = configureSite({ production, siteUrl, indexing });
  const head = renderHead(site);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const client = fileURLToPath(new URL('../dist/client/', import.meta.url));
  let vite: ViteDevServer | undefined;
  let template = '';
  let render: () => string;

  if (production) {
    template = await readFile(new URL('../dist/client/index.html', import.meta.url), 'utf8');
    ({ render } = await import(new URL('../dist/server/entry-server.js', import.meta.url).href));
  } else {
    const { createServer } = await import('vite');
    vite = await createServer({
      root,
      appType: 'custom',
      server: { middlewareMode: true, hmr: httpServer ? { server: httpServer } : false },
    });
  }

  const assets = production
    ? sirv(client, {
        etag: true,
        extensions: [],
        setHeaders(response, path) {
          response.setHeader(
            'Cache-Control',
            /[/\\]assets[/\\]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache',
          );
        },
      })
    : undefined;

  function send(response: ServerResponse, status: number, body: string, type = 'text/plain') {
    response.statusCode = status;
    response.setHeader('Content-Type', `${type}; charset=utf-8`);
    response.setHeader('Cache-Control', status === 200 ? 'no-cache' : 'no-store');
    if (status >= 400) response.setHeader('X-Robots-Tag', 'noindex');
    response.end(body);
  }

  function fail(response: ServerResponse, error: unknown) {
    if (error instanceof Error) vite?.ssrFixStacktrace(error);
    console.error(error);
    if (response.headersSent) response.destroy();
    else send(response, 500, 'The page could not be loaded. Please try again.');
  }

  async function page(request: IncomingMessage, response: ServerResponse) {
    let html = template;
    let renderPage = render;
    if (vite) {
      html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
      html = await vite.transformIndexHtml(request.url ?? '/', html);
      ({ render: renderPage } = await vite.ssrLoadModule('/src/entry-server.tsx'));
    }
    if (!html.includes('<!--app-html-->') || !html.includes('<!--page-head-->'))
      throw new Error('Missing SSR template outlet.');
    send(
      response,
      200,
      html.replace('<!--app-html-->', () => renderPage()).replace('<!--page-head-->', () => head),
      'text/html',
    );
  }

  function handler(request: IncomingMessage, response: ServerResponse) {
    if (!site.indexable) response.setHeader('X-Robots-Tag', 'noindex');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      send(response, 405, 'Method not allowed.');
      return;
    }
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    } catch {
      send(response, 400, 'Invalid request URL.');
      return;
    }
    if (path === '/') {
      void page(request, response).catch(error => fail(response, error));
    } else if (path === '/robots.txt') {
      send(response, 200, robots(site));
    } else if (path === '/sitemap.xml') {
      const xml = sitemap(site);
      if (xml) send(response, 200, xml, 'application/xml');
      else send(response, 404, 'The sitemap is unavailable for this deployment.');
    } else if (/^\/index\.html\/?$/.test(path)) {
      response.setHeader('Location', '/');
      send(response, 308, 'Redirecting to the homepage.');
    } else {
      const notFound = () => send(response, 404, 'Page not found.');
      if (/\.html(?:\/|$)/i.test(path)) {
        notFound();
        return;
      }
      try {
        if (vite)
          vite.middlewares(request, response, (error?: unknown) =>
            error ? fail(response, error) : notFound(),
          );
        else assets!(request, response, notFound);
      } catch (error) {
        fail(response, error);
      }
    }
  }

  return { handler, close: async () => vite?.close() };
}
