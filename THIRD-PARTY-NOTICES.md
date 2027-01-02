# Third-party notices

The following open-source packages support the research, feed-discovery and link-audit utilities:

- `@mozilla/readability` — Apache-2.0. Mozilla's article-content extraction library.
- `jsdom` — MIT. DOM implementation used to parse fetched HTML without executing page scripts.
- `turndown` — MIT. Converts extracted article HTML to Markdown.
- `rss-parser` — MIT. Parses public RSS/Atom publisher feeds.
- `lycheeverse/lychee-action` — Apache-2.0. GitHub Action wrapping the Lychee link checker.

The new source-fetch and RSS-discovery paths do not use paid API keys. The feeds are public publisher feeds; their entries are discovery hints only, and factual claims must be verified against the linked primary source before publication.

## Editorial poster renderer and bundled fonts

- `satori` — MPL-2.0. Converts structured editorial poster layouts into SVG.
- `@resvg/resvg-js` — MPL-2.0. Rasterizes Satori SVG output to PNG.
- Fraunces variable font — SIL Open Font License 1.1; bundled from Google Fonts. See `assets/fonts/FRAUNCES-OFL.txt`.
- Plus Jakarta Sans variable font — SIL Open Font License 1.1; bundled from Google Fonts. See `assets/fonts/PLUS-JAKARTA-SANS-OFL.txt`.
