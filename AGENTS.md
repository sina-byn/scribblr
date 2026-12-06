# Repository instructions

## Commits and changelog

- Always commit completed work before ending a task, unless the user explicitly asks to
  leave changes uncommitted. Commit after each verified logical unit so a large changeset
  does not accumulate between commits.
- Keep each commit focused on one scope. Split independent features, fixes, and workflow
  changes into separate commits; keep related implementation, tests, and documentation
  together. Review the staged diff and use a descriptive commit message.
- Update `CHANGELOG.md` in every commit that changes behavior, styling, documentation,
  or contributor workflow. Keep concise entries under `Unreleased`, grouped as Added,
  Changed, or Fixed. Record changes from the changelog's introduction onward.

## Commands and checks

- Use Node.js 24+ and npm; dependencies are locked in `package-lock.json`.
- `npm run build` runs `tsc -b` before Vite. For typechecking alone, use `npx tsc -b`.
  It produces `dist/client` assets and a `dist/server` React renderer. `npm start`
  runs the production Node SSR server; `npm run preview` runs it at port 4173.
  The TypeScript projects cover `src/`, `server/`, Vite, and Playwright configs;
  tests are outside that check.
- `npm test` runs `tests/*.test.ts` directly with Node's native TypeScript stripping.
  To run a matching test: `node --experimental-strip-types --test --test-name-pattern="crop" tests/signature.test.ts`.
  Tests import source modules directly, so keep geometry and reducer imports usable without a browser.
- Lint with `npm run lint` (Oxlint). Check changed files with
  `npx prettier --check <files>`; `npm run format:check` scans the repository.
  The Husky pre-commit hook only runs lint-staged's Prettier write step, so committing
  does not run lint, typechecking, or tests.

## Browser tests

- Install engines once with `npx playwright install chromium firefox webkit`.
- Playwright starts the SSR dev server at `http://localhost:5173` when needed and reuses an existing server
  outside CI. Its managed server uses `--strictPort` to prevent silently switching ports.
  Set `PLAYWRIGHT_BASE_URL` to target an externally managed server and skip automatic startup.
- `npm run test:browser` runs Chromium, Firefox, and WebKit. Focus a file, engine, and title with
  `npm run test:browser -- tests/browser/editor.spec.ts --project=chromium -g "crop"`.
- `npm run test:browser:production` builds and runs the suite against a fresh production
  server at `http://127.0.0.1:5180`. Use it for SSR, hydration, or server changes.
- Reuse `tests/browser/helpers.ts` for project imports, downloads, geometry, and pointer events.
  `installPointerHarness` stubs native capture for synthetic events; retain real pointer-capture
  coverage in `regression.spec.ts` when changing drawing input.
- Page media emulation does not reach SVG image subdocuments. Keep reduced-motion SVG
  document checks across engines and the native Chromium preference check for `<img>` exports.

## Implementation constraints

- The same React tree renders on the server and hydrates in the browser. Keep render-time
  state deterministic and browser APIs in subscriptions, effects, refs, or event handlers.
  Theme and motion preferences use matching server snapshots; preserve the early theme
  bootstrap when changing hydration. Server renders always start with a fresh empty project.
- Indexing URLs come from the validated `SITE_URL` origin, never request headers.
  Development, unconfigured hosts, and `INDEXING=disabled` deployments stay excluded
  from indexing. Keep canonical metadata, robots, and sitemap consistent.
- Before adding or changing text, consult the
  [web-typography skill](.opencode/skills/web-typography/SKILL.md). For interface text,
  apply its readability, hierarchy, link styling, font-loading, and responsive checks
  alongside the typography rules below. Report its current Quick Diagnostic score and
  any failing rows, distinguishing verified checks from checks still needing validation.
- Site colors use CSS variables in `src/index.css` under `:root` and `[data-theme='dark']`.
  Ink contrast selects light/dark paper independently of the site theme; the theme supplies
  each paper's palette. Keep paper colors in those tokens rather than component overrides.
  Keep the paper's explicit width, including on mobile, to contain its minimum height
  and aspect-ratio spacer within the card.
  The paper's grid spacer supplies its aspect ratio, while in-flow placeholder text can
  expand it for enlarged fonts. Hide the placeholder with visibility when ink appears so
  the drawing surface does not resize during a gesture.
- Typography uses shared `rem` tokens by role: body text, primary controls, labels, and
  values use `1rem`; supporting instructions use `0.875rem`; metadata uses `0.8125rem`;
  short decorative markers use `0.75rem`. Keep mottos and section markers subordinate
  through size, weight, and spacing, with readable contrast. Respect the browser's font
  preferences; do not shrink essential text at mobile breakpoints. Reflow must accommodate
  200% text enlargement, 320 CSS px viewports, and WCAG text-spacing overrides without clipping.
- Interactive targets are at least `2.75rem` (44 px at the default font size). Ink swatches
  have a separate visual circle inside the button's square hit area. Keep range inputs'
  full-height hit area separate from their thin track; style WebKit and Firefox pseudo-elements
  separately. Retain visible keyboard focus and contrast for control state indicators.
- The inline bootstrap in `index.html` runs before the stylesheet and React to prevent theme
  flashing. Keep its `scribblr-theme` storage key and preference rules aligned with
  `src/hooks/use-theme.ts`, and its browser color aligned with `--page-bg` and theme tests.
  Only theme preference persists automatically; project data does not.
- `src/lib/signature.ts` owns the versioned document, validation, geometry, timing, and frame
  sampling. Simplification applies to derived outlines only: preserve editable
  `[x, y, pressure, timeMs]` points and pauses between strokes. Pen pressure includes valid zero
  values; mouse and touch use simulated pressure.
- `src/App.tsx` measures the completed paths in the drawing pad with browser SVG `getBBox()`.
  Measurements are tied to the current paths; exports wait for matching bounds. Preserve
  `fitBounds`' outward rounding and ink-based crop rather than exporting the 800 × 400 pad.
- `src/lib/svg-export.ts` generates both preview and downloaded SVGs. Exports must animate
  independently inside a plain `<img>` using native SVG animation, retain a completed-ink
  reduced-motion fallback, and clip each animated stroke to its final outline. Give each
  copy/download a fresh identifier prefix to isolate inline clip paths and styles.
- `inputEpoch` in `src/hooks/use-signature.ts` remounts `DrawingPad` after undo, redo, clear,
  or load, resetting active pointer and timing refs. Preserve that reset when changing history.
- Project imports pass through `parseDocument` before replacing state; it validates limits
  and reconstructs the allowed schema, discarding unknown properties. Keep failed imports atomic.
- Drawing and project data stay in the browser. Persistence is explicit JSON save/open;
  there is no automatic persistence.
