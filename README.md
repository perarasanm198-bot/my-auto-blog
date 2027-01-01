# TechFind360 — automated AI editorial site

Astro static site with a GitHub Actions content workflow, topic queue, Search Console learning report and interactive automation estimator.

## Included
- Warm, mobile-first editorial design and Astro content collections.
- Guides index, article pages, About, Privacy and Affiliate Disclosure pages.
- Sitemap generation, canonical metadata and Article JSON-LD.
- Starter editorial guide and 15-topic queue.
- Gemini content generation with retry handling and safe skip if no API key is configured.
- Scheduled GitHub Actions workflow: Monday, Wednesday and Friday at 09:00 UTC.
- Search Console CSV learning report workflow.
- Interactive automation time-savings estimator.

## Local development
Requires Node.js 22 or newer.

```bash
npm install
npm run dev
npm run build
```

## Deploy with Cloudflare Pages
1. Create a Cloudflare Pages project and connect this repository.
2. Framework preset: Astro. Build command: `npm run build`. Output directory: `dist`.
3. Set `SITE_URL` to the actual deployed HTTPS URL in GitHub Actions Variables and Cloudflare environment variables.
4. Add `GEMINI_API_KEY` as a GitHub Actions Secret. Optional: `GEMINI_MODEL` as a variable (default: `gemini-3.5-flash-lite`).
5. Run the **Automated editorial publishing** workflow manually once to test. Scheduled runs need no laptop to stay on.

## Configure before public launch
- Replace `NEWSLETTER_SIGNUP_URL` with your real newsletter signup URL.
- Replace `DIGITAL_PRODUCT_URL` with your real checkout URL, or remove the CTA when you add one.
- Replace `AFFILIATE_URL` with approved, tested affiliate URLs. Do not publish placeholder URLs.
- Add real contact details and expand the privacy policy to reflect analytics, newsletter and affiliate services actually enabled.
- Verify article pricing, product claims and links before relying on them commercially. AI-generated content should receive human editorial review.
- Add IndexNow only after configuring a valid key and its matching public key file; this starter does not claim automatic Google indexing.

## Search Console learning input
Export a query performance CSV to `data/gsc-report.csv` with columns:
`query,clicks,impressions,ctr,position`

CTR must be a decimal (e.g. `0.025` for 2.5%). Run the **Search Console learning report** workflow manually. It flags opportunities; it does not rewrite or delete existing URLs.

## Cost and limits
The source code and GitHub Actions setup do not require a paid server. However, $0/month cannot be guaranteed: AI API usage, custom domains, hosting limits, email providers and third-party services may have changing free tiers or paid requirements. GitHub-hosted automation runs in the cloud, so your laptop does not need to remain on.

## Security
Never commit API keys. Use GitHub Actions Secrets. The generator writes plain Markdown from model output and does not render raw HTML. Review generated content before treating it as factual or publishing commercially.