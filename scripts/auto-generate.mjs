import fs from 'node:fs/promises';
import path from 'node:path';
import { writeArticleVisuals } from './generate-visuals.mjs';
import { generateSocialPack } from './social-pack.mjs';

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
const existingGuides = await Promise.all(files.map(async file => {
  const slug = file.replace(/\\.md$/i, '');
  const source = await fs.readFile(path.join(guidesDir, file), 'utf8');
  const titleLine = source.match(/^title:\\s*(.+)\\s*$/m)?.[1];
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
Editorial rules: ${rules.rules.join('; ')}
Avoid these phrases: ${rules.bannedFiller.join(', ')}
Existing guides available for internal links (use 2–3 relevant links, and only these exact paths; use each guide's natural, readable title as the Markdown link text—never expose raw hyphenated slugs): ${JSON.stringify(existingGuides)}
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
  if (fallback.length) response += `\n\n## Related guides\n\n${fallback.map(item => `- [${item.title}](${item.url})`).join('\n')}\n`;
}
const affiliateUrls = affiliateCatalog.map(item => item.url);
const usedAffiliates = affiliateUrls.filter(url => response.includes(url));
if (affiliateCatalog.length && usedAffiliates.length === 0) {
  const relevant = affiliateCatalog.slice(0, 2);
  response += `\n\n## Tools to explore\n\n${relevant.map(item => `- [${item.name}](${item.url}) — ${item.description || 'Review the provider’s current features and terms.'}`).join('\n')}\n\n*Affiliate disclosure: qualifying purchases may earn TechFind360 a commission at no extra cost to you.*\n`;
}
const visualSet = /compar|versus|vs\./i.test(topic.titleIdea) ? { hero: '/images/editorial/hero-comparison.svg', proof: '/images/editorial/pricing-proof.svg', heroAlt: 'A clean editorial comparison workspace with two side-by-side tool evaluation panels', heroCaption: 'A clear comparison starts with the work each tool needs to do.', proofAlt: 'A side-by-side plan verification workspace for checking published pricing and feature limits', proofCaption: 'Verify current pricing and plan limits on the provider’s own site.' } : { hero: '/images/editorial/hero-workspace.svg', proof: '/images/editorial/workflow-review.svg', heroAlt: 'A calm editorial workspace for researching and planning an AI workflow', heroCaption: 'Start with the task, then choose the simplest reliable workflow.', proofAlt: 'A workflow review desk showing a practical process and a human verification step', proofCaption: 'A useful workflow makes each hand-off and review step visible.' };
const diagramPath = await writeArticleVisuals({ root, slug: topic.slug, title: topic.titleIdea, markdown: response });
const proofFigure = `\n\n<figure class="editorial-figure"><img src="${visualSet.proof}" alt="${visualSet.proofAlt}" width="1200" height="900" loading="lazy" /><figcaption>${visualSet.proofCaption}</figcaption></figure>\n`;
const firstSection = response.search(/^## .+$/m);
if (firstSection >= 0) { const sectionEnd = response.indexOf('\n## ', firstSection + 4); const insertAt = sectionEnd >= 0 ? sectionEnd : response.length; response = response.slice(0, insertAt) + proofFigure + response.slice(insertAt); } else response += proofFigure;
const flowFigure = `\n\n<figure class="editorial-figure"><img src="${diagramPath}" alt="Four-step workflow diagram for ${topic.titleIdea}: trigger, process, integrate and complete" width="1200" height="900" loading="lazy" /><figcaption>The four-step workflow: trigger, process, integrate and verify completion.</figcaption></figure>\n`;
const verdictIndex = response.search(/^## (?:Conclusion|Verdict|Final thoughts|Frequently asked questions|FAQ)/im);
if (verdictIndex >= 0) response = response.slice(0, verdictIndex) + flowFigure + response.slice(verdictIndex); else response += flowFigure;
response = response.replace(/\n?[ \t]*<figure\b[\s\S]*?<\/figure>[ \t]*\n?/g, block => `\n\n${block.trim()}\n\n`).replace(/\n{3,}/g, '\n\n');
const frontmatter = `---\ntitle: ${JSON.stringify(topic.titleIdea)}\ndescription: ${JSON.stringify(`A practical, balanced guide to ${topic.keyword}, including trade-offs and steps.`)}\npubDate: ${new Date().toISOString().slice(0, 10)}\ncategory: ${JSON.stringify(topic.category)}\nauthor: "TechFind360 Editorial"\ncoverImage: ${JSON.stringify(visualSet.hero)}\ncoverAlt: ${JSON.stringify(visualSet.heroAlt)}\ncoverCaption: ${JSON.stringify(visualSet.heroCaption)}\nproofImage: ${JSON.stringify(visualSet.proof)}\nvisualCount: 3\n---\n\n`;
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
