# Changelog

Changes are recorded from the introduction of this changelog onward.

## Unreleased

### Added

- Render the page on each request with a Node server, then hydrate the browser editor.
- Add production browser checks for rendered HTML, JavaScript-disabled reading, hydration, and HTTP status codes.
- Link to the Scribblr GitHub repository from the footer.

### Changed

- Require completed work to be committed in small, focused scopes with changelog updates.
- Require the web-typography skill when adding or changing text, with diagnostic results for interface text.

### Fixed

- Make theme and reduced-motion initialization safe for server rendering and keep preview identifiers stable through hydration.
- Make the footer's perfect-freehand credit link to its upstream repository.
- Keep footer links underlined, keyboard accessible, and usable with enlarged text and on narrow screens.
