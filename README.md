# Scribblr

Draw a signature, give it motion, and export a transparent SVG fitted to the ink. Inspired by the animated signature in the footer of `sina-byn.vercel.app`.

Scribblr serves the initial page as HTML, then runs the editor in the browser. Drawing data is not sent to a server, and there are no runtime font, animation, or image-service dependencies.

## Getting started

Use Node.js 24 or newer and npm.

```sh
npm install
npm run dev
```

The development server renders HTML on each request and supports Vite hot updates. For a production build:

```sh
npm run build
npm start
```

The build writes browser assets to `dist/client` and the React server bundle to `dist/server`. `npm start` serves the production app at port 3000; `npm run preview` uses port 4173. Both use the same SSR handler. Set `HOST` and `PORT`, or pass `--host` and `--port`, to change the bind address. Occupied ports cause an error rather than a silent port change.

Deploy with Node.js 24+, `server/`, `src/lib/site.ts`, both `dist/` directories, and the production npm dependencies (`npm ci --omit=dev`). Run `npm start` behind your host's HTTPS endpoint. A static file host alone cannot run this server. The page's text and links remain available without JavaScript; drawing and exports require it.

## Indexing and sharing

Set `SITE_URL` to the production origin, such as `https://your-domain.example`, in your host's environment or a local `.env` file. `.env.example` lists the supported settings; development and production commands load `.env` when present. Use the real public domain, with no path, credentials, query, or fragment.

With `SITE_URL` configured, production responses include a descriptive title, description, canonical URL, Open Graph and Twitter metadata, and WebApplication structured data. `/robots.txt` permits crawling and points to `/sitemap.xml`, which lists the canonical homepage. Tracking parameters share that same canonical URL. Unknown URLs return `404`, and `/index.html` redirects to `/`.

Development and production instances without `SITE_URL` send `noindex` and disallow crawling. Set `INDEXING=disabled` on preview deployments to retain those exclusions even when `SITE_URL` is set. These instances do not serve a sitemap. Canonical and sharing URLs come from the configured origin, never from request headers.

The checked-in `public/social-card.png` is used for link previews. Regenerate it with `npm run social:build` after installing Playwright Chromium. After deployment, inspect the homepage's rendered HTML and submit `/sitemap.xml` through Google Search Console; indexing is controlled by the search engine.

## Using the editor

1. Draw with a mouse, finger, or pressure-sensitive pen. Undo, redo, and clear are below the drawing pad.
2. Adjust ink color, pen size, and smoothing. Pen input uses recorded pressure; mouse and touch use perfect-freehand's simulated pressure.
3. Choose **Set duration** to scale the recording to a chosen duration, or **As drawn** to retain its timing and pauses between strokes. Set the pause between repetitions and turn looping on or off.
4. Review the animated preview. Its play, pause, and replay controls affect only the preview, not the exported playback settings. The background toggle helps inspect light ink.
5. Download the animated SVG, download a static SVG, or copy the animated markup. **Save editable project** keeps the points and settings in JSON; **Open project** restores them.

Projects are not saved automatically. Save a project before closing or refreshing the page if you want to edit it later.

The header's theme selector offers **System**, **Light**, and **Dark**. System follows your device's appearance, including changes while the editor is open. An explicit choice is remembered in this browser; choosing System clears that override. Theme preference is separate from project data. Drawing and preview backgrounds stay suited to the ink color, and exported SVGs keep their chosen ink and transparent background.

Both themes use neutral interface colors. Text follows your browser's preferred font size, with defaults of 16 px for body text, controls, and values, 14 px for supporting instructions, 13 px for metadata, and 12 px for short decorative markers. Controls have at least 44 × 44 px click areas at the default size. The layout reflows on small screens and when text is enlarged.

## Tight content fitting

Exports measure the completed filled paths with the browser's SVG `getBBox()` API. The drawing pad's 800 × 400 coordinate space does **not** become the export's canvas.

- The root `viewBox`, intrinsic `width`, and intrinsic `height` follow the actual ink bounds.
- **Export padding** defaults to zero. It adds the chosen number of SVG units to each side.
- Bounds are rounded outwards to 0.01 SVG units to avoid cutting off geometry through decimal rounding.
- Cropping is recomputed when the handwriting, pen size, or smoothing changes. It includes dots, negative coordinates, and all strokes.
- Animated frames are clipped to their own completed stroke shape. The bounds stay fixed for the whole animation.
- No background rectangle is exported.

The editor intentionally leaves room around the signature for inspection. That editor space is not included in the file.

## Embedding on a website

Place the downloaded `signature.svg` in your website's public assets and use a normal image:

```html
<img
  src="/signature.svg"
  alt="My handwritten signature"
  width="320"
  style="display: block; max-width: 100%; height: auto;"
/>
```

The animation is native SVG and does not need Scribblr, React, or JavaScript on the destination website. The file carries its own aspect ratio; avoid forcing a conflicting width and height. `display: block` removes the extra baseline gap an inline image can have, separately from the SVG's content bounds.

Animated exports include a static completed signature for `prefers-reduced-motion: reduce`. A static SVG is also available as a separate download. A restrictive content security policy that blocks SVG styles or an SVG sanitizer that removes animation/clip definitions may require using the static download or adjusting that integration.

Copy SVG generates an independently named set of internal identifiers. When embedding multiple independently edited signatures inline, export or copy each separately. Duplicating the exact inline markup also duplicates its identifiers; `<img>` embeddings have isolated SVG documents.

## How it works

- **React + TypeScript + Vite** provide the editor; Tailwind's Vite plugin and a local stylesheet provide styling.
- **perfect-freehand** owns stroke geometry. `src/lib/signature.ts` converts its outline to SVG using the documented Q/T rendering approach.
- **simplify-js** removes redundant outline vertices with a 0.075 SVG-unit tolerance. The original coordinates, pressure, and timing remain intact in editable projects.
- A versioned document stores raw `[x, y, pressure, timeMs]` points, input device, ink settings, playback settings, and padding.
- Playback uses sampled progressive perfect-freehand paths with native SVG `<animate attributeName="d" calcMode="discrete">`. Each stroke is clipped to its final outline to prevent future parts appearing at self-crossings and to keep intermediate frames inside the crop.
- Sampling targets about 30 frames per second, with a bounded frame budget shared across strokes and an adaptive size budget. Unusually detailed drawings use fewer animation samples; the completed geometry is retained. Finished strokes are not repeated in later strokes' frame data. The editor displays the uncompressed estimated size.
- Preview and download use the same SVG generator. Native SVG timing provides pause/replay controls without a second animation engine.

The project imports at most 200 strokes, 20,000 points, a 10-minute recording, and 3 MB of JSON. Import validation checks the schema, finite coordinates, pressure, ordered timestamps, and settings before replacing the current document. Imported unknown properties are discarded.

## Checks

```sh
npm test
npm run lint
npm run build
npm run format:check
```

Install Playwright's browser binaries once, then run the browser suite:

```sh
npx playwright install chromium firefox webkit
npm run test:browser
npm run test:browser:production
```

Playwright starts the SSR development server at `http://localhost:5173` when needed and reuses an existing server outside CI. The production command builds first and starts a fresh server at `http://127.0.0.1:5180`. It stops servers it started when the run ends. Set `PLAYWRIGHT_BASE_URL` to test an externally managed server instead; this skips automatic startup.

Unit tests cover server rendering without browser APIs, indexing configuration, geometry, crop arithmetic, pressure, timing, serialization, import limits, and history. Browser tests run in Chromium, Firefox, and WebKit and cover initial HTML, JavaScript-disabled reading, hydration, indexing metadata, HTTP status codes, drawing, pointer ownership, cropping, native playback, SVG downloads and image embedding, reduced motion, themes, contrast, typography, target sizes, keyboard controls, text enlargement, text-spacing overrides, and mobile overflow. The managed production server uses `https://scribblr.example/` solely as a test canonical origin. Playwright WebKit is an automated engine check, not a substitute for testing a physical iPhone or Safari on macOS.

## Source layout

```text
src/
  entry-server.tsx                React HTML renderer
  main.tsx                        Browser hydration
  App.tsx                         Editor state integration and controls
  components/drawing-pad.tsx      Pointer capture and live ink
  components/signature-preview.tsx Native SVG playback controls
  components/range-field.tsx      Labeled settings control
  hooks/use-signature.ts          Document reducer and undo/redo
  lib/signature.ts                Model, geometry, frame sampling, validation
  lib/svg-export.ts               SVG serialization, bounds, and downloads
server/
  app.ts                          SSR and static asset request handler
  index.ts                        Node server startup
  seo.ts                          Canonical metadata, robots, and sitemap
tests/
  render.test.ts                  Server rendering without a DOM
  seo.test.ts                     Indexing configuration and metadata
  signature.test.ts               Node unit tests
  browser/editor.spec.ts          Playwright browser checks
  browser/accessibility.spec.ts   Typography, targets, keyboard input, and reflow checks
  browser/ssr.spec.ts             Initial HTML and hydration checks
```
