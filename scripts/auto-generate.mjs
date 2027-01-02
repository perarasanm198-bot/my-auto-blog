import fs from 'node:fs/promises';
import path from 'node:path';
import { generateArticleVisuals } from './generate-visuals.mjs';
import { generateSocialPack } from './social-pack.mjs';
import Parser from 'rss-parser';

const root = process.cwd();
const queuePath = path.join(root, 'src/data/topic-queue.json');
const guidesDir = path.join(root, 'src/content/guides');
const configPath = path.join(root, 'src/data/site-config.json');
const rulesPath = path.join(root, 'src/data/learning-rules.json');
const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.log('GEMINI_API_KEY is not configured; safely skipping generation.');
  process.exit(0);
}

const queue = JSON.parse(await fs.readFile(queuePath, 'utf8'));
const rules = JSON.parse(await fs.readFile(rulesPath, 'utf8'));
const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
const files = (await fs.readdir(guidesDir)).filter(file => file.endsWith('.md'));
const existing = new Set(files.map(file => file.replace(/\.md$/i, '').toLowerCase()));
const normalize = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const safeSlug = value => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72);
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const siteUrl = (process.env.SITE_URL || config.siteUrl || 'https://techfind360.pages.dev').replace(/\/+$/, '');

async function gemini(contents, generationConfig = {}, tools) {
  const body = { contents, generationConfig };
  if (tools) body.tools = tools;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error(`Gemini HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('\n').trim();
  if (!text) throw new Error('Gemini returned empty content.');
  return text;
}

function parseJson(text) {
  const clean = text.replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '').trim();
  const start = clean.indexOf('{'), end = clean.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? clean.slice(start, end + 1) : clean);
}

async function collectOfficialRssHints() {
  const feedConfigPath = path.join(root, 'src/data/trend-feeds.json');
  let feeds = [];
  try { feeds = JSON.parse(await fs.readFile(feedConfigPath, 'utf8')).feeds || []; }
  catch (error) { console.warn('RSS trend configuration unavailable:', error.message); return []; }
  const parser = new Parser({
    timeout: 10000,
    headers: { 'User-Agent': 'TechFind360 Editorial Research/1.0 (+https://techfind360.pages.dev/contact/)' }
  });
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const results = await Promise.allSettled(feeds.filter(feed => feed.enabled !== false).map(async feed => {
    const parsed = await parser.parseURL(feed.url);
    return (parsed.items || []).map(item => ({
      publisher: feed.name,
      title: String(item.title || '').replace(/\s+/g, ' ').trim().slice(0, 220),
      url: item.link || item.guid || '',
      publishedAt: item.isoDate || item.pubDate || '',
      summary: String(item.contentSnippet || item.summary || item.content || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320)
    })).filter(item => {
      const timestamp = Date.parse(item.publishedAt);
      return item.title && /^https:\/\//i.test(item.url) && (!Number.isFinite(timestamp) || timestamp >= cutoff) &&
        /\b(ai|agent|automation|workflow|mcp|model|developer|api|copilot|llm|n8n|zapier|integration|open.source)\b/i.test(item.title + ' ' + item.summary);
    });
  }));
  const hints = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
  for (const result of results) if (result.status === 'rejected') console.warn('An official RSS feed was skipped:', result.reason?.message || result.reason);
  const unique = new Map();
  for (const item of hints.sort((left, right) => Date.parse(right.publishedAt || 0) - Date.parse(left.publishedAt || 0))) {
    if (!unique.has(item.url)) unique.set(item.url, item);
  }
  const output = [...unique.values()].slice(0, 18);
  console.log('Collected ' + output.length + ' recent official RSS trend hints.');
  return output;
}

// Reconcile stale queue entries against files already present before selecting work.
let queueReconciled = false;
for (const item of queue) {
  if (item.status === 'queued' && existing.has(String(item.slug).toLowerCase())) {
    item.status = 'published';
    item.publishedAt = item.publishedAt || new Date().toISOString();
    queueReconciled = true;
  }
}
if (queueReconciled) await fs.writeFile(queuePath, JSON.stringify(queue, null, 2) + '\n', 'utf8');
let topic = queue.find(item => item.status === 'queued' && !existing.has(String(item.slug).toLowerCase()));
if (!topic) {
  console.log('No queued topic remains; discovering a fresh AI topic with Google Search grounding.');
  const known = queue.map(item => ({ slug: item.slug, title: item.titleIdea, keyword: item.keyword }));
  const rssHints = await collectOfficialRssHints();
  const prompt = `Research current AI tools and workflow automation developments using Google Search. Use these recent official publisher RSS headlines as topic-discovery hints, not as independently verified claims: ${JSON.stringify(rssHints)}. Open and verify any source you rely on; do not copy headlines as article claims. Prefer a useful tutorial, comparison or implementation guide based on a real product/documentation change. Propose exactly ONE genuinely useful, timely editorial topic for TechFind360, preferably a practical tool comparison or automation workflow. It must not duplicate these existing guide slugs or queued/published topics: ${JSON.stringify([...existing])}; known queue: ${JSON.stringify(known)}. Return only JSON: {"titleIdea":"...","keyword":"...","intent":"comparison|tutorial|best-for|explainer|troubleshooting","category":"AI Tools|Automation|Comparisons|AI Guides","monetizationAngle":"...","slug":"lowercase-hyphenated-slug"}. Use a factual, specific topic; no speculative product announcements or invented capabilities.`;
  let discovered;
  for (let attempt = 0; attempt < 3; attempt++) {
    const raw = await gemini([{ role: 'user', parts: [{ text: prompt }] }], { temperature: 0.45, responseMimeType: 'application/json', maxOutputTokens: 1200 }, [{ google_search: {} }]);
    discovered = parseJson(raw);
    const slug = safeSlug(discovered.slug || discovered.titleIdea);
    const titleKey = normalize(discovered.titleIdea);
    const duplicate = existing.has(slug) || queue.some(item => safeSlug(item.slug) === slug || normalize(item.titleIdea) === titleKey || normalize(item.keyword) === normalize(discovered.keyword));
    if (slug && discovered.titleIdea && discovered.keyword && !duplicate) {
      topic = { slug, titleIdea: String(discovered.titleIdea).trim(), keyword: String(discovered.keyword).trim(), intent: discovered.intent || 'comparison', category: discovered.category || 'AI Tools', monetizationAngle: discovered.monetizationAngle || 'AI software', status: 'queued', discoveredAt: new Date().toISOString() };
      queue.push(topic);
      await fs.writeFile(queuePath, JSON.stringify(queue, null, 2) + '\n', 'utf8');
      console.log('Added grounded trend topic:', topic.slug);
      break;
    }
  }
  if (!topic) throw new Error('Trend discovery could not produce a unique valid topic after 3 attempts.');
}

const affiliateRegistryPath = path.join(root, 'src/data/affiliates.json');
let affiliateRegistry = [];
try { affiliateRegistry = JSON.parse(await fs.readFile(affiliateRegistryPath, 'utf8')).programs || []; }
catch (error) { console.warn('Affiliate registry unavailable; affiliate links remain disabled:', error.message); }
const affiliateCatalog = affiliateRegistry
  .filter(item => item.enabled === true && typeof item.url === 'string' &&
    /^https:\/\//i.test(item.url) && !/AFFILIATE_URL|example\.com|placeholder/i.test(item.url))
  .map(item => ({ name: item.name || item.provider || 'Approved tool', url: item.url, description: item.description || '' }));
const existingGuides = await Promise.all(files.map(async file => {
  const slug = file.replace(/\.md$/i, '');
  const source = await fs.readFile(path.join(guidesDir, file), 'utf8');
  const titleLine = source.match(/^title:\s*(.+)\s*$/m)?.[1];
  let title = titleLine || slug.replace(/-/g, ' ');
  if (title.startsWith('"') && title.endsWith('"')) {
    try { title = JSON.parse(title); } catch { title = title.slice(1, -1); }
  } else if (title.startsWith("'") && title.endsWith("'")) {
    title = title.slice(1, -1).replace(/''/g, "'");
  }
  return { title: String(title).trim(), slug, url: `/guides/${slug}/` };
}));
const prompt = `Write a genuinely useful, balanced editorial guide in Markdown for TechFind360.
Topic: ${topic.titleIdea}
Primary keyword: ${topic.keyword}
Search intent: ${topic.intent}
Category: ${topic.category}
Verified research notes (use as factual anchors; preserve caveats and cite the supplied URLs using inline Markdown links): ${JSON.stringify(topic.researchNotes || [])}
Editorial angle: ${topic.editorialAngle || 'Balanced, practical buyer guidance.'}
Research checked on: ${topic.researchDate || 'not supplied'}
Editorial rules: ${rules.rules.join('; ')}
Avoid these phrases: ${rules.bannedFiller.join(', ')}
Existing guides available for internal links (use 2–3 relevant links, and only these exact paths; use each guide's natural, readable title as the Markdown link text—never expose raw hyphenated slugs): ${JSON.stringify(existingGuides)}
Approved affiliate catalog (only these real HTTPS URLs may be used; include 1–2 natural, clearly disclosed CTAs only when relevant): ${JSON.stringify(affiliateCatalog)}
Requirements: Write 1,300–1,800 words in the 2026–2027 Wirecutter + Zapier + Backlinko + AI Overviews editorial format. The page template supplies the only H1; do not output another H1. Start with an honest one-line subtitle (no hype) and a visible "Research checked: YYYY-MM-DD" line using the supplied research date, or today's date if the research notes are dated today; never imply a source was checked if it was not included in the research notes. Immediately after the opening/cover position, add a compact "## Quick answer" section with explicit "Pick [Tool] if…", "Pick [Tool] if…", and "Avoid [Tool] if…" statements, each grounded in supplied research. Add "## At a Glance" with a real Markdown pipe table that will render as semantic HTML, columns exactly "Tool | Best For | Starting Price | Free Limit | Main Trade-Off"; use "Not verified" / "Check current pricing" where the supplied research has no verified figure, and never guess. Add "## How We Evaluated" explaining transparent comparison criteria and "## Sources Checked" listing actual official URLs from supplied research notes; do not invent or claim hands-on testing. Add "## Tool Profiles" with a repeated scannable profile for each relevant tool: Best For, Pricing Snapshot, Pros, Honest Cons / Who Should Avoid, and a one-line Verdict. Include "## Cost Math and Switching Friction" explaining credits vs tasks vs operations vs seats, caps, hidden limits, data portability and migration effort only where supported by the notes; mark unknowns clearly. Add practical setup/use-case steps and the 2 editorial visuals may be inserted later. Add "## Frequently Asked Questions" with four useful questions; every answer must be 40–50 words, direct and self-contained, and avoid unsupported claims. Finish with "## Bottom-Line Decision Guide" and 2–3 natural contextual internal links to sibling guides using readable guide titles, never raw URL text. Keep claims balanced, explain who should NOT use each recommendation, avoid fake statistics, fake testing, fabricated quotations, invented prices and unverifiable comparisons. Cite supplied official source URLs inline and preserve caveats; advise readers to verify current prices before buying. Never invent affiliate URLs or use unapproved providers. If the approved affiliate catalog is empty, do not add affiliate links or pretend a link is affiliated. Return only Markdown.`;
let response, lastError;
for (let attempt = 0; attempt < 3; attempt++) {
  try { response = await gemini([{ role: 'user', parts: [{ text: prompt }] }], { temperature: 0.65, maxOutputTokens: 6500 }); break; }
  catch (error) { lastError = error; if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1))); }
}
if (!response) throw lastError || new Error('Article generation failed.');
response = response.replace(/^\`\`\`(?:markdown)?\s*/i, '').replace(/\s*\`\`\`$/, '').trim();
response = response.replace(/^\s*#\s+[^\n]+\s*(?:\r?\n)+/, '').trim();
response = response.split('BLUF:').join('Quick answer: ')
  .split('Verified Facts & Editorial Judgement').join('What we checked & our take')
  .split('Editorial note: ').join('')
  .split(' — ').join('. ');
try {
  const editorPrompt = `Act as a careful human magazine editor. Polish this draft for clarity, rhythm and warmth. Keep all factual claims, numbers, caveats, citations, URLs, Markdown links, headings, tables and code unchanged in meaning. Do not add facts, benchmarks, prices, quotes or sources. Prefer short, punchy paragraphs, concrete wording and natural contractions. Remove AI clichés (delve, landscape, game-changer, comprehensive guide, in today's fast-paced world), repetitive transitions and em-dash overuse. Keep the existing structure and return only the revised Markdown.\\n\\nDRAFT:\\n` + response;
  const polished = await gemini([{ role: 'user', parts: [{ text: editorPrompt }] }], { temperature: 0.35, maxOutputTokens: 6500 });
  if (polished && polished.length > response.length * 0.55) {
    response = polished.trim();
    response = response.replace(/^\\s*#\\s+[^\\n]+\\s*(?:\\r?\\n)+/, '').trim();
    console.log('Human-editor polish pass applied.');
  }
} catch (error) {
  console.warn('Human-editor polish skipped; original draft retained:', error.message);
}
const internalLinks = [...response.matchAll(/\]\((\/guides\/([a-z0-9-]+)\/?)(?:#[^)]+)?\)/g)].map(match => match[2]);
const validInternal = new Set(existingGuides.map(item => item.slug));
const safeLinks = [...new Set(internalLinks)].filter(slug => validInternal.has(slug));
if (safeLinks.length < 2) {
  const fallback = existingGuides.filter(item => item.slug !== topic.slug).slice(0, 3 - safeLinks.length);
  if (fallback.length) response += `\n\n## Related guides\n\n${fallback.map(item => `- [${item.title}](${item.url})`).join('\n')}\n`;
}
const finalWordCount = response.trim().split(/\s+/).filter(Boolean).length;
const finalInternalSlugs = [...new Set([...response.matchAll(/\]\((\/guides\/([a-z0-9-]+)\/?)(?:#[^)]+)?\)/g)].map(match => match[2]))];
const missingInternal = finalInternalSlugs.filter(slug => !validInternal.has(slug));
const clichePattern = /\b(?:delve|game[- ]changer|comprehensive guide|in today's fast-paced world)\b/gi;
const clicheHits = response.match(clichePattern) || [];
const requiredSections = [/^##\s+Quick answer/im, /^##\s+How We Evaluated/im, /^##\s+Sources Checked/im];
const missingSections = requiredSections.filter(pattern => !pattern.test(response));
if (finalWordCount < 1100) throw new Error('Editorial quality gate: guide is too short (' + finalWordCount + ' words; minimum 1,100).');
if (missingSections.length) throw new Error('Editorial quality gate: required sections missing: ' + missingSections.map(String).join(', '));
if (finalInternalSlugs.length < 2 || finalInternalSlugs.length > 4) throw new Error('Editorial quality gate: expected 2–4 contextual internal guide links; found ' + finalInternalSlugs.length + '.');
if (missingInternal.length) throw new Error('Editorial quality gate: broken internal guide links: ' + missingInternal.join(', '));
if (clicheHits.length > 0) throw new Error('Editorial quality gate: AI cliché detected: ' + clicheHits.join(', '));
console.log('Editorial quality gate passed: ' + finalWordCount + ' words, ' + finalInternalSlugs.length + ' internal links.');
const affiliateUrls = affiliateCatalog.map(item => item.url);
const usedAffiliates = affiliateUrls.filter(url => response.includes(url));
if (affiliateCatalog.length && usedAffiliates.length === 0) {
  const relevant = affiliateCatalog.slice(0, 2);
  response += `\n\n## Tools to explore\n\n${relevant.map(item => `- [${item.name}](${item.url}) — ${item.description || 'Review the provider’s current features and terms.'}`).join('\n')}\n\n*Affiliate disclosure: qualifying purchases may earn TechFind360 a commission at no extra cost to you.*\n`;
}
const visuals = await generateArticleVisuals({
  root,
  slug: topic.slug,
  title: topic.titleIdea,
  markdown: response,
  category: topic.category,
  description: 'A practical guide to ' + topic.keyword + ' with clear steps and honest trade-offs.'
});
for (const asset of [visuals.coverImage, visuals.insightImage, visuals.workflowImage, visuals.pinterestImage]) {
  if (!asset || !asset.startsWith('/images/')) throw new Error('Editorial quality gate: missing local visual asset path.');
  await fs.access(path.join(root, 'public', asset.slice(1)));
}

const htmlEscape = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const photoCredit = visuals.creditUrl
  ? 'Photo credit: <a href="' + htmlEscape(visuals.creditUrl) + '" rel="nofollow noopener noreferrer">' + htmlEscape(visuals.creditText) + '</a>' + (visuals.licenseUrl ? ' · <a href="' + htmlEscape(visuals.licenseUrl) + '" rel="nofollow noopener noreferrer">photo licence</a>.' : '.')
  : (visuals.creditText ? 'Photo by ' + htmlEscape(visuals.creditText) + (visuals.licenseUrl ? ' · <a href="' + htmlEscape(visuals.licenseUrl) + '" rel="nofollow noopener noreferrer">photo licence</a>.' : '.') : '');
const insightFigure = '<figure class="editorial-figure"><img src="' + visuals.insightImage + '" alt="Three key takeaways from ' + htmlEscape(topic.titleIdea) + '" width="1200" height="900" loading="lazy" /><figcaption>Three takeaways from the guide. ' + photoCredit + '</figcaption></figure>';
const workflowFigure = '<figure class="editorial-figure"><img src="' + visuals.workflowImage + '" alt="Four real steps from ' + htmlEscape(topic.titleIdea) + '" width="1200" height="900" loading="lazy" /><figcaption>A four-step workflow drawn from the article. ' + photoCredit + '</figcaption></figure>';
response = response.replace(/<figure\b[\s\S]*?<\/figure>/gi, '').replace(/\n{3,}/g, '\n\n').trim();
const firstSection = response.search(/^## .+$/m);
if (firstSection >= 0) {
  const sectionEnd = response.indexOf('\n## ', firstSection + 4);
  const insertAt = sectionEnd >= 0 ? sectionEnd : response.length;
  response = response.slice(0, insertAt) + '\n\n' + insightFigure + '\n\n' + response.slice(insertAt);
} else response += '\n\n' + insightFigure;
const verdictIndex = response.search(/^## (?:Conclusion|Verdict|Final thoughts|Frequently asked questions|FAQ)/im);
if (verdictIndex >= 0) response = response.slice(0, verdictIndex) + workflowFigure + '\n\n' + response.slice(verdictIndex);
else response += '\n\n' + workflowFigure;
response = response.replace(/\n{3,}/g, '\n\n').trim();
const titleBySlug = new Map(existingGuides.map(item => [item.slug, item.title]));
response = response.replace(/\[([^\]]+)\]\((\/guides\/([a-z0-9-]+)\/?)(?:#[^)]+)?\)/g, (whole, label, href, slug) => {
  const natural = titleBySlug.get(slug) || slug.replace(/-/g, ' ');
  return label.trim() === href || label.trim() === slug || label.trim().startsWith('/guides/') ? '[' + natural + '](' + href + ')' : whole;
});
response = response.replace(/(^|\s)\/guides\/([a-z0-9-]+)\/?(?=$|[\s,.;!?])/gm, (whole, prefix, slug) => {
  const natural = titleBySlug.get(slug) || slug.replace(/-/g, ' ');
  return prefix + '[' + natural + '](/guides/' + slug + '/)';
});
const frontmatter = `---\ntitle: ${JSON.stringify(topic.titleIdea)}\ndescription: ${JSON.stringify(`A practical, balanced guide to ${topic.keyword}, including trade-offs and steps.`)}\npubDate: ${new Date().toISOString().slice(0, 10)}\ncategory: ${JSON.stringify(topic.category)}\nauthor: "TechFind360 Editorial"\ncoverImage: ${JSON.stringify(visuals.coverImage)}\ncoverAlt: ${JSON.stringify('Clean editorial cover card for ' + topic.titleIdea)}\ncoverCaption: ${JSON.stringify(visuals.creditText || '')}\nproofImage: ${JSON.stringify(visuals.insightImage)}\ninsightImage: ${JSON.stringify(visuals.insightImage)}\nworkflowImage: ${JSON.stringify(visuals.workflowImage)}\npinterestImage: ${JSON.stringify(visuals.pinterestImage)}\nphotoCredit: ${JSON.stringify(visuals.creditText)}\nphotoCreditUrl: ${JSON.stringify(visuals.creditUrl)}\nphotoLicenseUrl: ${JSON.stringify(visuals.licenseUrl)}\nvisualCount: 4\n---\n\n`;
await fs.writeFile(path.join(guidesDir, topic.slug + '.md'), frontmatter + response + '\n', 'utf8');
topic.status = 'published';
topic.publishedAt = new Date().toISOString();
await fs.writeFile(queuePath, JSON.stringify(queue, null, 2) + '\n', 'utf8');
const exportDir = path.join(root, 'social-export');
await fs.mkdir(exportDir, { recursive: true });
try {
  await generateSocialPack({ root, slug: topic.slug, title: topic.titleIdea, markdown: frontmatter + response, gemini, siteUrl });
} catch (error) {
  console.warn('Social pack generation skipped without blocking the guide publish:', error.message);
}
console.log('Generated and published:', topic.slug);
