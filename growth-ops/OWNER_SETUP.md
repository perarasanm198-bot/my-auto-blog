# TechFind360 owner setup

**Current site:** https://techfind360.pages.dev  
**Canonical sitemap:** https://techfind360.pages.dev/sitemap-index.xml  
**Primary RSS:** https://techfind360.pages.dev/rss.xml  
**Pinterest-ready RSS:** https://techfind360.pages.dev/rss-social.xml  
**AI crawler index:** https://techfind360.pages.dev/llms.txt  
**Official contact:** techfind360.team@gmail.com

This checklist contains manual account tasks only. Do not buy a domain, activate a paid plan, or publish an affiliate URL without an explicit owner decision.

## 1. Google Search Console — submit sitemap and inspect the first eight guides

1. Sign in to [Google Search Console](https://search.google.com/search-console).
2. Select the verified **Domain** or **URL-prefix** property for `https://techfind360.pages.dev/`.
3. Open **Sitemaps** and submit this exact path:

   `sitemap-index.xml`

4. Open **URL inspection** and paste each URL below. Use **Test live URL** first; if it is available and canonicalised correctly, choose **Request indexing**. Indexing is not guaranteed.

   - https://techfind360.pages.dev/guides/ai-agent-security-checklist-before-granting-access/
   - https://techfind360.pages.dev/guides/ai-automation-basics/
   - https://techfind360.pages.dev/guides/best-free-ai-tools-for-freelancers/
   - https://techfind360.pages.dev/guides/best-relay-app-alternatives-2027/
   - https://techfind360.pages.dev/guides/gumloop-vs-make-vs-zapier-10000-ai-tasks/
   - https://techfind360.pages.dev/guides/lindy-ai-review-2027/
   - https://techfind360.pages.dev/guides/n8n-vs-make-vs-zapier-ai-automation/
   - https://techfind360.pages.dev/guides/what-are-mcp-servers-guide-free-setups/

5. Revisit the sitemap report after Google has crawled it. Investigate persistent fetch errors, discovered-but-not-indexed pages and duplicate canonical reports rather than repeatedly requesting indexing.

## 2. Bing Webmaster Tools — import Google data

1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters/).
2. Choose **Import from Google Search Console** and authorise the correct Google account.
3. Select the TechFind360 property and complete the import.
4. Confirm the site and sitemap appear. If the import does not bring the sitemap across, submit:

   `https://techfind360.pages.dev/sitemap-index.xml`

## 3. Pinterest Business — connect the RSS feed

1. Sign in to [Pinterest Business](https://business.pinterest.com/) and open the business account.
2. Open **Settings → Bulk create Pins → Auto-publish** (menu wording can vary by account/region).
3. Connect the RSS feed below and choose the destination board:

   `https://techfind360.pages.dev/rss-social.xml`

4. Save the feed and check the feed status. The feed includes only guides whose Pinterest poster exists and passes PNG type, dimensions and minimum-size validation.
5. Confirm the first imported Pin links to the matching canonical `/guides/<slug>/` URL. Review image crop and description before relying on unattended publishing.

## 4. Hashnode / Dev.to — canonical URL check

For each syndication destination, verify one published article before enabling unattended distribution:

- **Dev.to:** open the article's edit page and confirm the canonical URL points to the original TechFind360 guide, not the Dev.to copy. Use the original URL: `https://techfind360.pages.dev/guides/<slug>/`.
- **Hashnode:** in the article editor's SEO/canonical settings, set the original TechFind360 guide URL as the canonical URL. Do not publish duplicate copies without the canonical setting.
- Compare title, description and article body after import. Confirm outbound links and disclosure text survive formatting.
- If the destination does not expose a canonical setting for the draft, leave syndication disabled until the setting can be verified.

## 5. Affiliate applications — wait until 15–20 useful live guides

Apply only after the site has at least 15–20 genuinely useful, indexed or indexing-ready guides, a clear disclosure page and working contact details. Approval is not guaranteed; check current eligibility, payout country, attribution window, prohibited traffic sources and commission terms before applying.

Recommended programmes that fit the editorial topics:

| Programme | Official application / information | Editorial fit |
|---|---|---|
| Make Affiliate | https://www.make.com/affiliate | Workflow comparisons, Make tutorials and practical automation walkthroughs. |
| n8n Affiliate | https://n8n.io/affiliates/ | n8n Cloud reviews, workflow templates and self-hosting-vs-cloud explainers. |
| Hostinger Affiliate | https://www.hostinger.com/in/affiliates | VPS and hosting guides for self-hosted n8n and developer tools. |
| DigitalOcean Affiliates | https://www.digitalocean.com/affiliates | VPS, cloud infrastructure, Docker and deployment tutorials. |
| Zapier Partner Programme | https://zapier.com/partner-program | Check current programme availability and whether a content-publisher affiliate route is offered before applying. |

**Do not add a vendor link to an article just because an application was submitted.** Wait for approval, use the exact tracked URL supplied by the programme, record it in `src/data/affiliates.json`, then set that entry's `enabled` to `true`. Keep all other entries disabled. The build adds `rel="sponsored noopener noreferrer"` to links matching enabled registry URLs.

## 6. Future .com domain switch — owner approval required

Do not purchase a domain or change DNS until the owner explicitly approves the purchase and renewal cost.

When ready:

1. Buy the chosen domain and configure DNS / Cloudflare Pages custom-domain verification.
2. Update the GitHub Actions repository variable `SITE_URL` to the final HTTPS origin, for example `https://www.yourbrand.com` (replace with the domain actually purchased).
3. Update `siteUrl` in `src/data/site-config.json` to the same canonical origin. Keep the trailing slash convention consistent (the build normalises it).
4. Configure permanent **301** redirects from every old `https://techfind360.pages.dev/*` path to the matching new-domain path. Preserve guide slugs, trailing-slash behaviour and query strings where possible. Do not redirect every URL to the homepage.
5. Verify HTTPS, canonical tags, sitemap, RSS, Pinterest RSS, `llms.txt`, robots.txt, internal links and all guide URLs on the new domain.
6. Add and verify the new domain property in Google Search Console; submit the new sitemap and use Google's Change of Address tool if eligible. Keep the old property active and monitor indexing.
7. Add the new site in Bing Webmaster Tools and submit its sitemap. Update Pinterest RSS, Hashnode/Dev.to canonicals, social profile links and affiliate destination settings.
8. Keep redirects active long-term. Do not remove the old domain or Cloudflare Pages hostname while search engines and external links still use it.

## Five-minute recurring owner check

- [ ] Check the latest GitHub Actions run is green and the latest guide is live.
- [ ] Check GSC sitemap status and any new indexing/canonical errors.
- [ ] Check Bing sitemap and crawl reports.
- [ ] Check Pinterest auto-publish feed status and the latest Pin.
- [ ] Review affiliate applications and tracked links only after approval.

**Automation boundaries:** GitHub Actions can generate, build, publish and notify IndexNow. Account verification, Search Console requests, Bing import, Pinterest authorisation, syndication canonical settings, affiliate applications and domain purchases require the owner.
