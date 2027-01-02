# TechFind360 Google and Bing indexing baseline

**Prepared:** 2 January 2027  
**Property:** `https://techfind360.pages.dev`  
**Sitemap:** [sitemap-index.xml](https://techfind360.pages.dev/sitemap-index.xml) → [sitemap-0.xml](https://techfind360.pages.dev/sitemap-0.xml)  
**State:** Public technical checks are complete; private Google Search Console and Bing Webmaster Tools metrics are **not available from this public GitHub repository or an unauthenticated CLI fetch**. No indexing, click, impression or average-position number is guessed here.

## Ready-to-fill 16-URL baseline

`HTTP/Asset Status` records the public fetch result. All listed HTML pages returned HTTP 200 and their current OG image URL returned HTTP 200 with `image/png`.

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
2. In the same report, export the **Pages** table as CSV (`GSC-Pages-28d.csv`).
3. Open **Indexing → Pages** and export the report (`GSC-Indexing-Pages.csv`), including reason/status categories.
4. Open **Sitemaps**, select the sitemap-index entry and capture its status, last read and discovered-page count (`GSC-Sitemaps.png`).
5. Use **URL Inspection** for each of the 16 URLs above and capture indexed/not indexed, last crawl, Google-selected canonical and any crawl/indexing issue. A combined notes sheet or 16 screenshots is fine.

### Bing Webmaster Tools

1. Open **Sitemaps** and capture the status for `https://techfind360.pages.dev/sitemap-index.xml` (`Bing-Sitemap-Status.png`).
2. Use **URL Inspection** for the 16 listed URLs and capture/export indexed status, last crawl and any canonical/crawl issue (`Bing-URL-Inspection`).
3. Open **IndexNow** and capture key verification plus recent submission status (`Bing-IndexNow-Status.png`).
4. Export **Search Performance** as CSV for the same 28-day window if available (`Bing-Search-Performance-28d.csv`).

## Public technical and notification checks already completed

- Sitemap index and child sitemap are reachable; the child sitemap contains the 16 URLs tracked above.
- Every sitemap URL returned HTTP 200; each has title, description, matching canonical, one H1 and no meta `noindex` directive.
- All nine OG images checked (homepage + eight guide covers) return HTTP 200 and `image/png`.
- `/rss-social.xml` returns application/xml and contains all eight guide URLs with 1000×1500 PNG enclosures.
- The IndexNow key file exists at `/a7c9e2f4b6d8a1c3e5f7092b4d6f8a10.txt`, returns HTTP 200 `text/plain`, and matches `indexNowKey` in `src/data/site-config.json`.
- The IndexNow workflow previously ran only by manual dispatch. A push trigger for guide/key changes was added. After commit `5b9fd51`, the push-triggered run completed successfully: **IndexNow accepted all eight published guide URLs (HTTP 200)**.
- No separate Google/Bing sitemap-ping workflow was found in the repository. The sitemap is generated during the site build; submit/monitor it in GSC and Bing Webmaster Tools. IndexNow is the automated URL-notification mechanism currently configured.

## Files to upload here to complete the private baseline

**Google:** `GSC-Queries-28d.csv`, `GSC-Pages-28d.csv`, `GSC-Indexing-Pages.csv`, `GSC-Sitemaps.png`, and the 16 URL Inspection results (screenshots or a combined CSV/notes file).

**Bing:** `Bing-Search-Performance-28d.csv` (if available), `Bing-Sitemap-Status.png`, `Bing-IndexNow-Status.png`, and the 16 URL Inspection results.

Do not send account passwords, API keys or other credentials. Screenshots/exports should show property and date range but can hide unrelated account identifiers.


## Live account observations — 2 January 2027

Observed directly in the verified Google Search Console URL-prefix property `https://techfind360.pages.dev/` on 2 January 2027:

- **Ownership:** verified owner; property selected and accessible.
- **Sitemap index:** submitted 2 January 2027; status **Couldn't fetch**; last-read date blank; discovered pages 0; discovered videos 0. The separately submitted `sitemap-0.xml` also showed **Couldn't fetch**, blank last-read date and 0 discovered pages/videos.
- **Public endpoint cross-check:** at the time of this update, the sitemap index endpoint returned a sitemap index pointing to `sitemap-0.xml`; the child sitemap endpoint returned a sitemap containing exactly 16 URLs. This public fetch does not override the Search Console status; investigate Google's fetch failure and recheck after the property has processed.
- **Indexing → Pages:** Search Console displayed “Processing data, please check again in a day or so.” Indexed and not-indexed totals were not available. Therefore the indexed baseline is **unavailable / 16**, not a guessed count.
- **Performance → Search results:** the longest available range was Last 16 months (2025-08-02 through 2027-01-02). Search Console displayed “Processing data, please check again in a day or so”; clicks and impressions were unavailable, and the Queries table showed “No data.” No clicks or impressions have been inferred.
- **Eight guide URL inspections:** all eight returned “URL is not on Google” / “URL is unknown to Google”; no referring sitemap or referring page was detected in the inspection details.
- **Request indexing:** attempts for `/guides/ai-agent-security-checklist-before-granting-access/`, `/guides/n8n-vs-make-vs-zapier-ai-automation/` and `/guides/what-are-mcp-servers-guide-free-setups/` returned **Quota Exceeded**. Requests were not submitted. The remaining five guide URLs were inspected but not successfully submitted for indexing.

### Live GSC baseline summary

| Metric | Observed value |
|---|---|
| Property ownership | Verified owner |
| Sitemap index status | Couldn't fetch |
| Sitemap discovered URLs | 0 (GSC report) |
| Public child sitemap URLs | 16 |
| Indexed pages | Not yet reported; Pages report processing |
| Clicks | Not yet reported; Performance report processing |
| Impressions | Not yet reported; Performance report processing |
| Guide URLs inspected | 8 |
| Guide URLs reported indexed | 0 of 8 |
| Successful indexing requests | 0; quota exceeded on attempted requests |
| Bing sitemap / indexing / performance | Not yet inspected in this live session |
| Pinterest RSS auto-publish | Not yet connected or verified |

**Next action:** investigate why Google reports “Couldn't fetch” despite the public sitemap endpoints responding, then revisit GSC after its processing delay. Do not repeatedly spend URL-inspection requests while the property-level quota is exhausted. Bing and Pinterest remain owner-login-dependent and are not marked complete.
