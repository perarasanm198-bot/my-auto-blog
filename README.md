# TechFind360 — automated AI editorial site

Astro static site with GitHub Actions publishing, a topic queue, IndexNow notifications and a Search Console learning report.

## Included
- Mobile-first editorial design and Astro content collections.
- Guides index, article pages, About, Contact, Editorial Policy, Privacy and Affiliate Disclosure pages.
- Canonical metadata, Article JSON-LD, sitemap index and robots.txt.
- Gemini-assisted guide generation with retry handling and safe skip if no API key is configured.
- Scheduled GitHub Actions workflow: Monday, Wednesday and Friday at 09:00 UTC.
- IndexNow notification for newly generated guide URLs. IndexNow is used by participating search engines; it does not submit URLs to Google.
- Search Console CSV learning report. It flags opportunities but does not silently rewrite articles.
- Interactive automation time-savings estimator.

## Local development
Requires Node.js 22 or newer.

```bash
npm install
npm run dev
npm run build
```

## Deployment and automation
- Cloudflare Pages project: `techfind360`, connected to `main`, build command `npm run build`, output `dist`.
- Production URL: `https://techfind360.pages.dev`.
- `SITE_URL` is set in Cloudflare Pages Production variables and is also the fallback in `src/data/site-config.json`.
- Add `GEMINI_API_KEY` as a GitHub Actions Secret. Optional: `GEMINI_MODEL` as a GitHub Actions variable.
- Scheduled GitHub Actions runs in the cloud; the user's laptop does not need to remain on.

## Monetization configuration
Newsletter, digital product and affiliate URLs are intentionally blank until real accounts and approved links exist. Do not add placeholder links to the live site.
- Add a real Beehiiv (or other provider) signup URL to `newsletter.url`.
- Add a real Payhip (or other checkout) product URL to `products.digitalProductUrl` when a product is ready.
- Add only approved and tested affiliate URLs to `affiliateCatalog`.
- Add a public contact email to `email` when an active editorial inbox exists.
- Update the privacy notice whenever analytics, newsletter embeds, advertising or other tracking services are enabled.

## Search Console learning input
Export a Google Search Console Queries CSV to `data/gsc-report.csv` with columns Query, Clicks, Impressions, CTR and Position. The parser supports quoted CSV fields and percentage CTR values. Run the **Search Console learning report** workflow manually. It flags high-impression, low-CTR opportunities; it does not change URLs or article content.

## Cost and limits
The code and GitHub Actions workflow do not require a paid server. $0/month cannot be guaranteed: Gemini API usage, custom domains, hosting limits and third-party services may have changing free tiers or paid requirements. AI-generated content should receive human factual and editorial review.

## Security
Never commit API keys. Use GitHub Actions Secrets for credentials. The IndexNow key is public by protocol design and is verified by its matching text file at the site root; it is not an account password or API credential.
