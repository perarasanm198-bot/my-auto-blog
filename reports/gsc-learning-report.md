# GSC learning report

No `data/gsc-report.csv` file was available when this report template was committed. Export a Google Search Console Queries CSV with Query, Clicks, Impressions, CTR and Position columns, save it as `data/gsc-report.csv`, then run `npm run learn`.

The learning script writes this report with flagged search opportunities and, when `GEMINI_API_KEY` is configured, AI-generated title and opening-hook suggestions plus up to two deduplicated editorial rules. Suggestions require human review; existing article slugs are never changed.
