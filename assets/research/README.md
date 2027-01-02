# Source research notes

Run the zero-key source extractor from the repository root:

```bash
npm install
npm run fetch:source -- --url https://openai.com/news/ --slug openai-news
```

The script fetches a public HTTPS HTML page, extracts the article with Mozilla Readability, converts it to Markdown with Turndown, and writes a Markdown note plus JSON metadata under `assets/research/`.

Safety and provenance:
- HTTPS only; local/private IP addresses and internal hostnames are rejected.
- Redirect destinations are revalidated.
- HTML responses are capped at 5 MB and fetched with a timeout.
- Scripts are not executed in jsdom.
- Each note records the final source URL, fetch time, publisher, word count and SHA-256 content hash.
- Extracted notes are research material, not automatically verified facts. Recheck prices, features and release dates against the live primary source before publication.

The auto-generation workflow also reads the official RSS feeds listed in `src/data/trend-feeds.json` when it needs a new topic. Recent headlines are only discovery hints; Google Search grounding and primary-source review remain necessary.
