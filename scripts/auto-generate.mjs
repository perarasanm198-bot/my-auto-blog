import fs from 'node:fs/promises';
import path from 'node:path';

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

let topic = queue.find(item => item.status === 'queued' && !existing.has(String(item.slug).toLowerCase()));
if (!topic) {
  console.log('No queued topic remains; discovering a fresh AI topic with Google Search grounding.');
  const known = queue.map(item => ({ slug: item.slug, title: item.titleIdea, keyword: item.keyword }));
  const prompt = `Research current AI tools and workflow automation developments using Google Search. Propose exactly ONE genuinely useful, timely editorial topic for TechFind360, preferably a practical tool comparison or automation workflow. It must not duplicate these existing guide slugs or queued/published topics: ${JSON.stringify([...existing])}; known queue: ${JSON.stringify(known)}. Return only JSON: {"titleIdea":"...","keyword":"...","intent":"comparison|tutorial|best-for|explainer|troubleshooting","category":"AI Tools|Automation|Comparisons|AI Guides","monetizationAngle":"...","slug":"lowercase-hyphenated-slug"}. Use a factual, specific topic; no speculative product announcements or invented capabilities.`;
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

const affiliateCatalog = (Array.isArray(config.affiliateCatalog) ? config.affiliateCatalog : [])
  .filter(item => typeof item.url === 'string' && /^https:\/\//i.test(item.url) && !/AFFILIATE_URL|example\.com|placeholder/i.test(item.url))
  .map(item => ({ name: item.name || item.title || 'Approved tool', url: item.url, description: item.description || '' }));
const existingGuides = files.map(file => ({ slug: file.replace(/\.md$/i, ''), url: `/guides/${file.replace(/\.md$/i, '')}/` }));
const prompt = `Write a genuinely useful, balanced editorial guide in Markdown for TechFind360.
Topic: ${topic.titleIdea}
Primary keyword: ${topic.keyword}
Search intent: ${topic.intent}
Category: ${topic.category}
Editorial rules: ${rules.rules.join('; ')}
Avoid these phrases: ${rules.bannedFiller.join(', ')}
Existing guides available for internal links (use 2–3 relevant links, and only these exact paths): ${JSON.stringify(existingGuides)}
Approved affiliate catalog (only these real HTTPS URLs may be used; include 1–2 natural, clearly disclosed CTAs only when relevant): ${JSON.stringify(affiliateCatalog)}
Requirements: 1,200–1,700 words; clear direct opening; concise TL;DR; practical sections; honest trade-offs; explain who should NOT use the recommended approach; no invented prices, benchmarks, personal testing claims, quotes or citations; say when facts need verification; include comparison table if relevant; actionable steps; four useful FAQs; end with a short conclusion. Use 2–3 relevant internal links to existing guides. Never invent affiliate URLs or use unapproved providers. If the approved affiliate catalog is empty, do not add affiliate links or pretend a link is affiliated. Do not include YAML frontmatter or a top-level H1 title (the page template supplies it). Return only Markdown.`;
let response, lastError;
for (let attempt = 0; attempt < 3; attempt++) {
  try { response = await gemini([{ role: 'user', parts: [{ text: prompt }] }], { temperature: 0.65, maxOutputTokens: 6500 }); break; }
  catch (error) { lastError = error; if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1))); }
}
if (!response) throw lastError || new Error('Article generation failed.');
response = response.replace(/^\`\`\`(?:markdown)?\s*/i, '').replace(/\s*\`\`\`$/, '').trim();
response = response.replace(/^\s*#\s+[^\n]+\s*(?:\r?\n)+/, '').trim();
const internalLinks = [...response.matchAll(/\]\((\/guides\/([a-z0-9-]+)\/?)(?:#[^)]+)?\)/g)].map(match => match[2]);
const validInternal = new Set(existingGuides.map(item => item.slug));
const safeLinks = [...new Set(internalLinks)].filter(slug => validInternal.has(slug));
if (safeLinks.length < 2) {
  const fallback = existingGuides.filter(item => item.slug !== topic.slug).slice(0, 3 - safeLinks.length);
  if (fallback.length) response += `\n\n## Related guides\n\n${fallback.map(item => `- [${item.slug.replace(/-/g, ' ')}](${item.url})`).join('\n')}\n`;
}
const affiliateUrls = affiliateCatalog.map(item => item.url);
const usedAffiliates = affiliateUrls.filter(url => response.includes(url));
if (affiliateCatalog.length && usedAffiliates.length === 0) {
  const relevant = affiliateCatalog.slice(0, 2);
  response += `\n\n## Tools to explore\n\n${relevant.map(item => `- [${item.name}](${item.url}) — ${item.description || 'Review the provider’s current features and terms.'}`).join('\n')}\n\n*Affiliate disclosure: qualifying purchases may earn TechFind360 a commission at no extra cost to you.*\n`;
}
const escapeXml = value => String(value).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
const titleLines = String(topic.titleIdea).split(/\s+/);
const shortTitle = titleLines.join(' ').slice(0, 72);
const category = escapeXml(topic.category || 'AI Guides');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0B1220"/><stop offset="1" stop-color="#1D4ED8"/></linearGradient></defs><rect width="1200" height="630" fill="url(#g)"/><circle cx="1030" cy="90" r="230" fill="#60A5FA" opacity=".13"/><circle cx="100" cy="620" r="260" fill="#93C5FD" opacity=".10"/><text x="82" y="112" fill="#93C5FD" font-family="Arial,sans-serif" font-size="26" letter-spacing="5">TECHFIND360 · ${category.toUpperCase()}</text><foreignObject x="82" y="170" width="1030" height="330"><div xmlns="http://www.w3.org/1999/xhtml" style="font-family:Arial,sans-serif;font-weight:700;font-size:58px;line-height:1.16;color:#fff">${escapeXml(shortTitle)}</div></foreignObject><text x="84" y="570" fill="#CBD5E1" font-family="Arial,sans-serif" font-size="22">Clear-eyed guides to AI tools and automation.</text></svg>`;
const coversDir = path.join(root, 'public/covers');
await fs.mkdir(coversDir, { recursive: true });
await fs.writeFile(path.join(coversDir, topic.slug + '.svg'), svg, 'utf8');
const frontmatter = `---\ntitle: ${JSON.stringify(topic.titleIdea)}\ndescription: ${JSON.stringify(`A practical, balanced guide to ${topic.keyword}, including trade-offs and steps.`)}\npubDate: ${new Date().toISOString().slice(0, 10)}\ncategory: ${JSON.stringify(topic.category)}\nauthor: "TechFind360 Editorial"\nheroImage: "/covers/${topic.slug}.svg"\n---\n\n`;
await fs.writeFile(path.join(guidesDir, topic.slug + '.md'), frontmatter + response + '\n', 'utf8');
topic.status = 'published';
topic.publishedAt = new Date().toISOString();
await fs.writeFile(queuePath, JSON.stringify(queue, null, 2) + '\n', 'utf8');
const exportDir = path.join(root, 'social-export');
await fs.mkdir(exportDir, { recursive: true });
await fs.writeFile(path.join(exportDir, topic.slug + '.txt'), `X / LinkedIn draft angles for: ${topic.titleIdea}\n\nCreate a short post using the article's strongest practical insight. Verify every claim and add the canonical article URL after deployment.\n\nShort video idea: explain one trade-off in under 45 seconds.\n`);
console.log('Generated and published:', topic.slug);
