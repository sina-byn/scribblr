# Changelog

Changes are recorded from the introduction of this changelog onward.

## Unreleased

### Added

- Add canonical metadata, a sitemap, robots directives, WebApplication structured data, and a social preview image using a configured production origin.
- Render the page on each request with a Node server, then hydrate the browser editor.
- Add production browser checks for rendered HTML, JavaScript-disabled reading, hydration, and HTTP status codes.
- Link to the Scribblr GitHub repository from the footer.

### Changed

- Describe the signature generator in the page introduction and search metadata.
- Require completed work to be committed in small, focused scopes with changelog updates.
- Require the web-typography skill when adding or changing text, with diagnostic results for interface text.

### Fixed

- Seek non-looping previews to their final frame before stopping playback.
- Verify reduced-motion SVG documents in every engine and image embedding with Chromium's native motion preference.
- Make theme and reduced-motion initialization safe for server rendering and keep preview identifiers stable through hydration.
- Make the footer's perfect-freehand credit link to its upstream repository.
- Keep footer links underlined, keyboard accessible, and usable with enlarged text and on narrow screens.
