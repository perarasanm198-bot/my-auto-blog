# TechFind360 Google and Bing indexing baseline

**Prepared:** 2 January 2027  
**Property:** `https://techfind360.pages.dev`  
**Sitemap:** [sitemap-index.xml](https://techfind360.pages.dev/sitemap-index.xml) → [sitemap-0.xml](https://techfind360.pages.dev/sitemap-0.xml)  
**State:** Public technical checks are complete; private Google Search Console and Bing Webmaster Tools metrics are **not available from this public GitHub repository or an unauthenticated CLI fetch**. No indexing, click, impression or average-position number is guessed here. Upload the exports/screenshots listed below to fill this tracker.

## Ready-to-fill 16-URL baseline

`HTTP/Asset Status` records the public fetch result. All listed HTML pages returned HTTP 200 and their current OG image URL returned HTTP 200 with `image/png` (the same homepage editorial PNG is used on non-guide pages; guides use their own cover poster).

| URL | Type | HTTP/Asset Status | GSC Indexed? | Last Crawl | Clicks (28d) | Impressions (28d) | Avg Pos | Bing Indexed? | Action |
|---|---|---|---|---|---:|---:|---:|---|---|
| `/` | Homepage | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/` | Guide index | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/tools/` | Tools | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/about/` | About | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/contact/` | Contact | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/disclosure/` | Disclosure | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/editorial-policy/` | Editorial policy | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/privacy/` | Privacy | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/ai-agent-security-checklist-before-granting-access/` | Guide | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/ai-automation-basics/` | Guide | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/best-free-ai-tools-for-freelancers/` | Guide | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/best-relay-app-alternatives-2027/` | Guide | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/gumloop-vs-make-vs-zapier-10000-ai-tasks/` | Guide | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/lindy-ai-review-2027/` | Guide | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/n8n-vs-make-vs-zapier-ai-automation/` | Guide | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |
| `/guides/what-are-mcp-servers-guide-free-setups/` | Guide | 200 HTML; OG PNG 200 | Pending export | — | — | — | — | Pending export | Inspect indexing status; compare query/page performance where relevant |

## Five-minute export checklist

### Google Search Console

1. Open the `techfind360.pages.dev` property. In **Performance → Search results**, select **Search type: Web** and **Last 28 days**. Export the **Queries** table as CSV (`GSC-Queries-28d.csv`).
2. In the same report, export the **Pages** table as CSV (`GSC-Pages-28d.csv`). These two exports provide clicks, impressions, CTR and average position by query/page.
3. Open **Indexing → Pages** and export the report (`GSC-Indexing-Pages.csv`), including the reason/status categories.
4. Open **Sitemaps**, select the sitemap-index entry and capture a screenshot showing submitted sitemap URL, last read, discovered pages and status (`GSC-Sitemaps.png`).
5. Use **URL Inspection** for each of the 16 URLs above and capture the result (indexed/not indexed, last crawl, canonical selected by Google, and any crawl/indexing issue). A combined notes sheet or 16 screenshots is fine.

### Bing Webmaster Tools

1. Open **Sitemaps** and capture the status for `https://techfind360.pages.dev/sitemap-index.xml` (`Bing-Sitemap-Status.png`).
2. Use **URL Inspection** for the 16 listed URLs and capture or export indexed status, last crawl and any detected canonical/crawl issue (`Bing-URL-Inspection`).
3. Open the **IndexNow** section and capture key-verification and recent submission status (`Bing-IndexNow-Status.png`). The public key file exists and is configured in the repository; this screenshot confirms Bing's own verification/receipt state.
4. Export **Search Performance** as CSV for the same 28-day window if available (`Bing-Search-Performance-28d.csv`).

## What is already verified publicly

- Sitemap index and child sitemap are reachable; the child sitemap contains the 16 URLs tracked above.
- Every sitemap URL returned HTTP 200; each has a title, description, matching canonical, one H1 and no meta `noindex` directive.
- All nine OG images checked (homepage + eight guide covers) return HTTP 200 and `image/png`.
- `/rss-social.xml` returns application/xml and contains all eight guide URLs with 1000×1500 PNG enclosures.
- The IndexNow key file exists at `/a7c9e2f4b6d8a1c3e5f7092b4d6f8a10.txt`, returns HTTP 200 `text/plain`, and matches `indexNowKey` in `src/data/site-config.json`.
- The repository's IndexNow workflow previously only supported manual `workflow_dispatch`. This change adds a push trigger for guide/key changes so guide commits automatically run the existing submission script. The post-commit workflow run must still complete successfully in GitHub Actions to confirm receipt.

## Files to upload here to complete the private baseline

**Google:** `GSC-Queries-28d.csv`, `GSC-Pages-28d.csv`, `GSC-Indexing-Pages.csv`, `GSC-Sitemaps.png`, and the 16 URL Inspection results (screenshots or a combined CSV/notes file).

**Bing:** `Bing-Search-Performance-28d.csv` (if available), `Bing-Sitemap-Status.png`, `Bing-IndexNow-Status.png`, and the 16 URL Inspection results.

Do not send account passwords, API keys or other credentials. Screenshots/exports should show the property and date range but can hide unrelated account identifiers.
