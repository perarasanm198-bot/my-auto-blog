import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

const MIN_BYTES = 10 * 1024;
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';
const STOP_WORDS = new Set(['the','and','for','with','from','into','your','what','how','best','free','guide','2027','2026','vs','versus','tools','tool','using','use','small','business','businesses','practical','complete','review']);
const safeSlug = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72);
const cleanText = (value, max = 180) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/[\x60*_>#]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const xml = (value) => String(value || '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const quoted = (value) => JSON.stringify(String(value ?? ''));
const escapeHtml = xml;

function readFrontmatter(source) {
  const match = String(source).match(/^---\s*\n([\s\S]*?)\n---/);
  const raw = match ? match[1] : '';
  const get = (key) => {
    const line = raw.split(/\r?\n/).find((item) => item.startsWith(key + ':'));
    if (!line) return '';
    const value = line.slice(key.length + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) { try { return JSON.parse(value); } catch {} }
    if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
    return value;
  };
  return { raw, title: get('title'), description: get('description'), category: get('category') || 'AI Guides', coverImage: get('coverImage'), tools: get('tools') };
}
function setFrontmatterValue(raw, key, value) {
  const line = key + ': ' + (typeof value === 'number' ? value : quoted(value));
  const lines = raw.split(/\r?\n/);
  const index = lines.findIndex((item) => new RegExp('^' + key + ':').test(item));
  if (index >= 0) lines[index] = line;
  else lines.push(line);
  return lines.join('\n');
}
function wrapWords(value, maxChars, maxLines = 3) {
  const words = cleanText(value, 240).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (next.length > maxChars && line) { lines.push(line); line = word; }
    else line = next;
    if (lines.length === maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) lines[maxLines - 1] = lines[maxLines - 1].replace(/[.,;:!?-]*$/, '') + '…';
  return lines;
}
function wrapSvgText(value, maxWidth, fontSize, maxLines = 3) {
  const words = cleanText(value, 240).split(/\s+/).filter(Boolean);
  const measure = (value) => [...value].reduce((sum, char) => sum + ('MW@#%&'.includes(char) ? .86 : "il.,'!:;|".includes(char) ? .3 : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.includes(char) ? .66 : .55), 0) * fontSize;
  let size = fontSize, lines = [];
  for (; size >= 30; size--) {
    lines = []; let line = '';
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (measure(next) > maxWidth && line) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines && lines.every((item) => measure(item) <= maxWidth)) break;
  }
  if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/[.,;:!?-]*$/, '') + '…'; }
  return { lines, fontSize: size };
}
function stripMarkdown(value) {
  return cleanText(String(value || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1').replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').replace(/\*\*/g, ''), 260);
}
function extractTakeaways(markdown, title) {
  const candidates = [];
  for (const line of String(markdown || '').split(/\r?\n/)) {
    if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) {
      const value = stripMarkdown(line);
      if (value.length >= 24 && !/^frequently asked questions/i.test(value)) candidates.push(value);
    }
  }
  const chosen = [];
  for (const value of candidates) {
    if (!chosen.some((item) => item.toLowerCase() === value.toLowerCase())) chosen.push(value);
    if (chosen.length === 3) break;
  }
  if (chosen.length < 3) {
    const paragraphs = String(markdown || '').replace(/^---[\s\S]*?---/m, '').split(/\n\s*\n/)
      .map((block) => block.trim()).filter((block) => block && !block.startsWith('#') && !block.startsWith('<figure'));
    for (const paragraph of paragraphs) {
      const sentence = stripMarkdown(paragraph.split(/(?<=[.!?])\s+/)[0] || paragraph);
      if (sentence.length >= 24 && !chosen.includes(sentence)) chosen.push(sentence);
      if (chosen.length === 3) break;
    }
  }
  while (chosen.length < 3) chosen.push('Review the trade-offs and verify the details that matter for ' + cleanText(title, 70) + '.');
  return chosen.slice(0, 3);
}
function extractWorkflowSteps(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*1[.)]\s+/.test(lines[i])) continue;
    const block = [];
    let expected = 1;
    for (let j = i; j < lines.length; j++) {
      const match = lines[j].match(/^\s*(\d+)[.)]\s+(.+)$/);
      if (!match) { if (block.length && !lines[j].trim()) break; if (!block.length && !lines[j].trim()) continue; if (block.length) break; continue; }
      if (Number(match[1]) !== expected) break;
      block.push(stripMarkdown(match[2])); expected++;
      if (block.length === 8) break;
    }
    if (block.length) blocks.push(block);
  }
  blocks.sort((a, b) => b.length - a.length);
  const steps = (blocks[0] || []).slice(0, 4);
  const headings = [...String(markdown || '').matchAll(/^##\s+(.+)$/gm)].map((match) => cleanText(match[1], 64));
  for (const heading of headings) { if (steps.length >= 4) break; if (!steps.some((s) => s.toLowerCase() === heading.toLowerCase())) steps.push(heading); }
  while (steps.length < 4) steps.push('Review the result before moving on');
  return steps.slice(0, 4);
}
function extractVerdict(markdown, description, title) {
  const section = String(markdown || '').match(/^##\s+(?:Conclusion|Verdict|Final thoughts)[^\n]*\n([\s\S]*?)(?=\n##\s|$)/im)?.[1] || '';
  const paragraph = section.split(/\n\s*\n/).map((item) => stripMarkdown(item)).find((item) => item.length > 24);
  return cleanText(paragraph || description || ('A practical guide to ' + title + ' with clear steps and honest trade-offs.'), 150);
}
function photoKeywords(title, description, slug) {
  const source = cleanText(title + ' ' + description + ' ' + slug, 300).toLowerCase();
  const articleQueries = {
    'ai-automation-basics': 'technology laptop',
    'best-free-ai-tools-for-freelancers': 'freelance computer',
    'best-relay-app-alternatives-2027': 'software office computer',
    'gumloop-vs-make-vs-zapier-10000-ai-tasks': 'computer workspace',
    'n8n-vs-make-vs-zapier-ai-automation': 'automation laptop',
    'what-are-mcp-servers-guide-free-setups': 'server room'
  };
  if (articleQueries[slug]) return articleQueries[slug];
  if (/\b(server|servers|mcp|protocol|hosting|api|datacenter)\b/.test(source)) return 'server room';
  if (/\b(freelancer|freelancers|freelance|creator|creators)\b/.test(source)) return 'freelance computer';
  if (/\b(automation|workflow|zapier|gumloop|n8n|make)\b/.test(source)) return 'automation laptop';
  if (/\b(relay|software|app|apps|tool|tools|platform)\b/.test(source)) return 'computer workspace';
  return 'technology laptop';
}
async function jsonRequest(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' from ' + new URL(url).hostname);
  return response.json();
}
async function saveImageBuffer(buffer, destination) {
  const metadata = await sharp(buffer, { failOn: 'none' }).metadata();
  if (!metadata.width || !metadata.height || metadata.width < 320 || metadata.height < 220) throw new Error('Downloaded image has invalid dimensions: ' + JSON.stringify(metadata));
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await sharp(buffer, { failOn: 'none' }).rotate().resize({ width: 2000, height: 1500, fit: 'inside', withoutEnlargement: false })
    .jpeg({ quality: 90, mozjpeg: true }).toFile(destination);
  return metadata;
}
async function downloadImage(url, destination) {
  const response = await fetch(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'TechFind360 Editorial Visual Bot/1.0 (+https://techfind360.pages.dev/contact/)' }, signal: AbortSignal.timeout(25000), redirect: 'follow' });
  if (!response.ok) throw new Error('Image download HTTP ' + response.status);
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (!type.startsWith('image/')) throw new Error('Image provider returned a non-image content type: ' + type);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 8 * 1024 || bytes.length > 18 * 1024 * 1024) throw new Error('Image payload size is outside the safe range.');
  return saveImageBuffer(bytes, destination);
}
async function geminiPhoto(prompt, destination) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY not configured');
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(IMAGE_MODEL) + ':generateContent?key=' + encodeURIComponent(key);
  const data = await jsonRequest(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'] }
  }) });
  const parts = data.candidates?.[0]?.content?.parts || [];
  const part = parts.find((item) => item.inlineData?.data || item.inline_data?.data);
  const encoded = part?.inlineData?.data || part?.inline_data?.data;
  if (!encoded) throw new Error('Gemini returned no generated image bytes.');
  await saveImageBuffer(Buffer.from(encoded, 'base64'), destination);
  return { provider: 'Gemini', license: 'AI-generated', creator: 'TechFind360', sourceUrl: '', credit: '' };
}
async function pexelsPhoto(query, destination, slug = '') {
  const key = process.env.PEXELS_API_KEY;
  if (!key) throw new Error('PEXELS_API_KEY not configured');
  const data = await jsonRequest('https://api.pexels.com/v1/search?query=' + encodeURIComponent(query) + '&orientation=landscape&per_page=12', {
    headers: { Authorization: key, 'User-Agent': 'TechFind360 Editorial Visual Bot/1.0' }
  });
  const photos = (data.photos || []).filter((item) => item.src?.landscape || item.src?.large);\n  const hash = [...String(slug)].reduce((value, char) => ((value * 31) + char.charCodeAt(0)) >>> 0, 11);\n  const photo = photos.length ? photos[hash % photos.length] : null;
  if (!photo) throw new Error('Pexels returned no landscape photographs.');
  await downloadImage(photo.src.landscape || photo.src.large, destination);
  const creator = photo.photographer || 'Pexels photographer';
  return { provider: 'Pexels', license: 'Pexels License', licenseUrl: 'https://www.pexels.com/license/', creator, sourceUrl: photo.url || 'https://www.pexels.com/', credit: 'Photo by ' + creator + ' via Pexels' };
}
async function pixabayPhoto(query, destination, slug = '') {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) throw new Error('PIXABAY_API_KEY not configured');
  const data = await jsonRequest('https://pixabay.com/api/?key=' + encodeURIComponent(key) + '&q=' + encodeURIComponent(query) + '&image_type=photo&orientation=horizontal&safesearch=true&per_page=30&min_width=1200', {});
  const photos = (data.hits || []).filter((item) => item.largeImageURL && item.imageWidth >= 1200);\n  const hash = [...String(slug)].reduce((value, char) => ((value * 31) + char.charCodeAt(0)) >>> 0, 23);\n  const photo = photos.length ? photos[hash % photos.length] : null;
  if (!photo) throw new Error('Pixabay returned no high-resolution landscape photographs.');
  await downloadImage(photo.largeImageURL, destination);
  const creator = photo.user || 'Pixabay contributor';
  return { provider: 'Pixabay', license: 'Pixabay Content License', licenseUrl: 'https://pixabay.com/service/license-summary/', creator, sourceUrl: photo.pageURL || 'https://pixabay.com/', credit: 'Photo by ' + creator + ' via Pixabay', sourceId: String(photo.id) };
}
async function unsplashPhoto(query, destination, slug = '') {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) throw new Error('UNSPLASH_ACCESS_KEY not configured');
  const data = await jsonRequest('https://api.unsplash.com/search/photos?query=' + encodeURIComponent(query) + '&orientation=landscape&per_page=12&content_filter=high', {
    headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' }
  });
  const photos = (data.results || []).filter((item) => item.urls?.regular);\n  const hash = [...String(slug)].reduce((value, char) => ((value * 31) + char.charCodeAt(0)) >>> 0, 37);\n  const photo = photos.length ? photos[hash % photos.length] : null;
  if (!photo) throw new Error('Unsplash returned no landscape photographs.');
  if (photo.links?.download_location) {
    try { await jsonRequest(photo.links.download_location, { headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' } }); }
    catch (error) { console.warn('Unsplash download tracking did not complete: ' + error.message); }
  }
  await downloadImage(photo.urls.regular, destination);
  const creator = photo.user?.name || 'Unsplash photographer';
  return { provider: 'Unsplash', license: 'Unsplash License', licenseUrl: 'https://unsplash.com/license', creator, sourceUrl: photo.links?.html || 'https://unsplash.com/', credit: 'Photo by ' + creator + ' via Unsplash' };
}
async function openversePhoto(query, destination, slug = '') {
  const url = 'https://api.openverse.org/v1/images/?q=' + encodeURIComponent(query) +
    '&license_type=commercial&license=cc0,by,pdm&aspect_ratio=wide&size=large&page_size=20&format=json';
  const data = await jsonRequest(url, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'TechFind360 Editorial Visual Bot/1.0 (+https://techfind360.pages.dev/contact/)'
    }
  });
  const blocked = /\\b(architecture|architectural|building|buildings|landmark|monument|church|temple|museum|storefront|shopfront|shopping|crowd|crowds|street|cityscape|skyline|tower|bridge)\\b/i;
  const workspace = /\\b(workspace|workstation|desk|laptop|computer|keyboard|monitor|office|home office|desktop)\\b/i;
  const results = (data.results || []).filter((item) => {
    const text = [item.title, ...(item.tags || []).map((tag) => tag.name)].join(' ');
    return item.url && ['cc0', 'pdm', 'by'].includes(String(item.license || '').toLowerCase()) &&
      Number(item.width || 0) >= 800 && Number(item.height || 0) >= 350 &&
      !blocked.test(text) && workspace.test(text);
  });
  if (!results.length) throw new Error('Openverse returned no large CC0, PDM or CC BY wide photographs for ' + query + '.');

  const terms = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const score = (photo) => {
    const text = [photo.title, ...(photo.tags || []).map((tag) => tag.name)].join(' ').toLowerCase();
    const topicMatches = terms.reduce((sum, term) => sum + (text.includes(term) ? 6 : 0), 0);
    const sceneMatches = ['workspace','office','computer','laptop','desk','technology','business','indoors','workstation','homeoffice','server','data center','freelance']
      .reduce((sum, term) => sum + (text.includes(term) ? 1 : 0), 0);
    return topicMatches + sceneMatches;
  };
  results.sort((a, b) => score(b) - score(a) ||
    (Number(b.width || 0) * Number(b.height || 0)) - (Number(a.width || 0) * Number(a.height || 0)));

  const hash = [...String(slug)].reduce((value, char) => ((value * 31) + char.charCodeAt(0)) >>> 0, 7);
  const poolSize = Math.min(results.length, 12);
  const offset = poolSize ? hash % poolSize : 0;
  const ordered = [...results.slice(offset, poolSize), ...results.slice(0, offset), ...results.slice(poolSize)];

  let lastError;
  for (const photo of ordered.slice(0, 12)) {
    try {
      await downloadImage(photo.url, destination);
      const creator = photo.creator || 'Openverse contributor';
      const landing = photo.foreign_landing_url || photo.detail_url || 'https://openverse.org/';
      const license = String(photo.license || '').toUpperCase() + (photo.license_version ? ' ' + photo.license_version : '');
      return {
        provider: 'Openverse',
        license,
        creator,
        sourceUrl: landing,
        licenseUrl: photo.license_url || ('https://creativecommons.org/licenses/' + String(photo.license).toLowerCase() + '/' + (photo.license_version || '4.0') + '/'),
        credit: 'Photo by ' + creator + ' · ' + license + ' · Openverse'
      };
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error('Openverse images could not be downloaded.');
}
async function stockPhoto(root, slug, destination) {
  const stockDir = path.join(root, 'public/images/stock');
  let files = [];
  try { files = (await fs.readdir(stockDir)).filter((file) => /\.jpe?g$/i.test(file)); } catch {}
  if (files.length) {
    const targetTokens = new Set(slug.split(/[-_]+/).filter(Boolean));
    files.sort((a, b) => {
      const score = (file) => file.toLowerCase().replace(/\.[^.]+$/, '').split(/[-_]+/).reduce((sum, token) => sum + (targetTokens.has(token) ? 2 : 0), 0);
      return score(b) - score(a) || a.localeCompare(b);
    });
    await fs.copyFile(path.join(stockDir, files[0]), destination);
    const priorSlug = path.basename(files[0]).replace(/\.jpe?g$/i, '');
    try {
      const metadata = JSON.parse(await fs.readFile(path.join(root, 'assets/generated-photos', priorSlug, 'source.json'), 'utf8'));
      return { ...metadata, provider: 'Bundled stock photo', credit: (metadata.credit || 'TechFind360 stock library') + ' · local stock copy' };
    } catch {
      return { provider: 'Bundled stock photo', license: 'Original TechFind360 artwork', creator: 'TechFind360 stock library', sourceUrl: '', licenseUrl: '', credit: 'From the TechFind360 bundled photo library' };
    }
  }
  const generatedDir = path.join(root, 'assets/generated-photos');
  try {
    const slugs = (await fs.readdir(generatedDir)).sort();
    for (const prior of slugs) {
      const source = path.join(generatedDir, prior, 'source.jpg');
      try {
        await fs.copyFile(source, destination);
        const metadata = JSON.parse(await fs.readFile(path.join(generatedDir, prior, 'source.json'), 'utf8'));
        return { ...metadata, provider: 'Bundled source photo', credit: (metadata.credit || 'TechFind360 stock library') + ' · local source copy' };
      } catch {}
    }
  } catch {}
  const fallbackSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1200" viewBox="0 0 1800 1200"><defs><linearGradient id="wall" x2="0" y2="1"><stop stop-color="#f6e8cb"/><stop offset="1" stop-color="#d5c29c"/></linearGradient><linearGradient id="desk" x2="0" y2="1"><stop stop-color="#c9965d"/><stop offset="1" stop-color="#754a2d"/></linearGradient><linearGradient id="window" x2="1" y2="1"><stop stop-color="#fff9dc"/><stop offset="1" stop-color="#f4c76d"/></linearGradient><filter id="blur"><feGaussianBlur stdDeviation="30"/></filter></defs><rect width="1800" height="1200" fill="url(#wall)"/><circle cx="290" cy="190" r="330" fill="#fff1bd" opacity=".65" filter="url(#blur)"/><rect x="1050" y="105" width="540" height="540" rx="18" fill="#6c7761"/><rect x="1078" y="132" width="484" height="486" fill="url(#window)"/><path d="M1320 132v486M1078 376h484" stroke="#e5d4ad" stroke-width="18"/><path d="M0 770h1800v430H0z" fill="url(#desk)"/><path d="M640 780l90-250h360l98 250z" fill="#202d31"/><rect x="755" y="550" width="380" height="230" rx="20" fill="#34454a"/><rect x="780" y="575" width="330" height="178" rx="8" fill="#9db1a6"/><path d="M700 780h500l120 32H580z" fill="#4c5552"/><rect x="250" y="690" width="100" height="90" rx="8" fill="#4e6844"/><path d="M300 690c-95-95-35-210 10-245 70 100 65 170-10 245M320 690c20-125 115-170 175-165-35 115-95 165-175 165" fill="#68865a"/><rect x="1380" y="690" width="170" height="90" rx="12" fill="#f3eee0"/><path d="M1425 690v-82h75v82" fill="#d8b875"/><rect x="1385" y="778" width="160" height="12" rx="6" fill="#6a4b32"/></svg>';
  const fallbackPath = path.join(stockDir, 'fallback-sunlit-workspace.jpg');
  await fs.mkdir(stockDir, { recursive: true });
  await sharp(Buffer.from(fallbackSvg)).jpeg({ quality: 90, mozjpeg: true }).toFile(fallbackPath);
  await fs.copyFile(fallbackPath, destination);
  return { provider: 'Bundled sunlit fallback scene', license: 'Original TechFind360 artwork', creator: 'TechFind360', sourceUrl: '', licenseUrl: '', credit: 'Original TechFind360 sunlit fallback artwork' };
}
async function choosePhoto(root, slug, title, description, destination) {
  const scenes = {
    'best-relay-app-alternatives-2027': 'A warm, quiet home-office scene: slim silver laptop on a pale oak desk, small ceramic coffee cup and soft leafy plant, gentle morning sunlight, uncluttered ivory wall, editorial lifestyle photography.',
    'gumloop-vs-make-vs-zapier-10000-ai-tasks': 'A distinct overhead three-quarter view of a minimalist creative workspace: open dark laptop with a completely blank softly lit screen, neutral notebook and pencil on a walnut desk, warm directional window light, no other devices.',
    'best-free-ai-tools-for-freelancers': 'A calm freelancer desk by a bright home window: open laptop viewed from the side with a blank dark screen, warm linen notebook, ceramic mug and small green plant, natural oak surface, soft golden morning light.'
  };
  const scene = scenes[slug] || 'A sunlit minimalist desk workspace with a laptop, natural wood and warm morning window light.';
  const prompt = [
    'Create a premium photorealistic editorial photograph for a technology publication about: ' + title + '.',
    scene,
    'Landscape 16:9 composition, natural warm ivory and wood palette, believable photography, no people, no storefronts, no architecture or building facades.',
    'The laptop screen must be completely blank and unlit. Strictly NO text, letters, numbers, diagrams, annotations, labels, logos, watermarks, signage, posters, UI screenshots or readable marks anywhere in the image.'
  ].join(' ');
  if (process.env.PEXELS_API_KEY) {
    try { return await pexelsPhoto(photoKeywords(title, description, slug) + ' warm editorial workspace', destination, slug); }
    catch (error) { console.warn('Pexels photo fallback for ' + slug + ': ' + error.message); }
  }
  if (process.env.PIXABAY_API_KEY) {
    try { return await pixabayPhoto(photoKeywords(title, description, slug) + ' warm editorial workspace', destination, slug); }
    catch (error) { console.warn('Pixabay photo fallback for ' + slug + ': ' + error.message); }
  }
  if (process.env.UNSPLASH_ACCESS_KEY) {
    try { return await unsplashPhoto(photoKeywords(title, description, slug) + ' natural editorial photography', destination, slug); }
    catch (error) { console.warn('Unsplash photo fallback for ' + slug + ': ' + error.message); }
  }
  try { return await geminiPhoto(prompt, destination); }
  catch (error) { console.warn('Gemini photo fallback for ' + slug + ': ' + error.message); }
  return null;
}

function node(type, style, children = []) {
  return { type, props: { style: Array.isArray(children) ? { display: 'flex', ...style } : style, children } };
}
const textStyle = { fontFamily: 'Plus Jakarta Sans', color: '#F8FAF4' };
function badgeNode(category) {
  return node('div', {
    display: 'flex', alignSelf: 'flex-start', padding: '12px 22px',
    borderRadius: '24px', backgroundColor: '#F8FAF4', color: '#263238',
    fontFamily: 'Plus Jakarta Sans', fontSize: 16, fontWeight: 800,
    letterSpacing: 1
  }, 'TECHFIND360  ·  ' + cleanText(category, 30).toUpperCase());
}
function footerNode(credit, fontSize = 12) {
  return node('div', {
    display: 'flex', justifyContent: 'flex-end', width: '100%',
    color: 'rgba(248,250,244,.82)', fontFamily: 'Plus Jakarta Sans',
    fontSize, lineHeight: 1.3
  }, cleanText(credit, 90));
}
function posterRoot(width, height, backgroundColor, children, padding = 72) {
  return node('div', {
    display: 'flex', flexDirection: 'column', width, height,
    boxSizing: 'border-box', padding, backgroundColor,
    color: '#F8FAF4', fontFamily: 'Plus Jakarta Sans',
    overflow: 'hidden'
  }, children);
}
const COVER_STYLES = {
  'ai-agent-security-checklist-before-granting-access': 'B',
  'best-free-ai-tools-for-freelancers': 'C',
  'best-relay-app-alternatives-2027': 'A',
  'gumloop-vs-make-vs-zapier-10000-ai-tasks': 'A',
  'lindy-ai-review-2027': 'D',
  'what-are-mcp-servers-guide-free-setups': 'B',
  'ai-automation-basics': 'D',
  'n8n-vs-make-vs-zapier-ai-automation': 'A',
  'firecrawl-local-vs-firecrawl-blood-ai-agents': 'A'
};
const SHORT_HEADLINES = {
  'ai-agent-security-checklist-before-granting-access': 'Secure AI Agents',
  'best-free-ai-tools-for-freelancers': 'Free AI Tools for Freelancers',
  'best-relay-app-alternatives-2027': 'Best Relay Alternatives',
  'gumloop-vs-make-vs-zapier-10000-ai-tasks': '10,000 AI Runs Compared',
  'lindy-ai-review-2027': 'Inside Lindy AI',
  'what-are-mcp-servers-guide-free-setups': 'MCP Servers, Explained',
  'ai-automation-basics': 'AI Automation Basics',
  'n8n-vs-make-vs-zapier-ai-automation': 'Automation Tools Compared',
  'firecrawl-local-vs-firecrawl-blood-ai-agents': 'Firecrawl Local vs Blood'
};
const headlineFor = (slug, title) => SHORT_HEADLINES[slug] || cleanText(title, 52).split(/\s+/).slice(0, 6).join(' ');
const styleFor = (slug) => COVER_STYLES[slug] || (/[vV]s|comparison/i.test(slug) ? 'A' : /security|mcp|server/i.test(slug) ? 'B' : /review|workflow|automation/i.test(slug) ? 'D' : 'C');
function brandMark(dark = false) {
  return node('div', { display:'flex', alignItems:'center', gap:10 }, [
    node('div',{display:'flex',width:26,height:26,borderRadius:7,backgroundColor:dark?'#F4F4F5':'#18181B',alignItems:'center',justifyContent:'center'},[
      node('div',{width:12,height:12,borderRadius:3,backgroundColor:dark?'#09090B':'#FFFFFF'})
    ]),
    node('div',{fontFamily:'Plus Jakarta Sans',fontSize:14,fontWeight:800,letterSpacing:1,color:dark?'#F4F4F5':'#18181B'},'TECHFIND360')
  ]);
}
function mosaic(slug) {
  const hash = [...slug].reduce((v,ch)=>((v*33)+ch.charCodeAt(0))>>>0,5381);
  const palette=['#34D399','#22D3EE','#FBBF24','#F4F4F5','#A78BFA'];
  const cells=[];
  for(let i=0;i<64;i++){
    const n=(hash^(i*2654435761))>>>0;
    const active=((n>>>3)%5)!==0;
    cells.push(node('div',{width:24,height:24,borderRadius: i%7===0?8:5,backgroundColor:active?palette[n%palette.length]:'#27272A',opacity:active?0.96:0.48}));
  }
  return node('div',{display:'flex',flexDirection:'row',flexWrap:'wrap',width:224,height:224,gap:8,padding:12,borderRadius:30,backgroundColor:'#18181B',border:'1px solid #3F3F46'},cells);
}
// Keep product labels derived from actual compared vendors; the migration subject (Relay.app) is not a replacement tool.
function extractComparisonTools(slug, title, explicitTools = '') {
  const catalogue = [
    ['n8n', /(?:^|[^a-z0-9])n8n(?:$|[^a-z0-9])/i],
    ['Make', /(?:^|[^a-z0-9])make(?:\.com)?(?:$|[^a-z0-9])/i],
    ['Zapier', /(?:^|[^a-z0-9])zapier(?:$|[^a-z0-9])/i],
    ['Gumloop', /(?:^|[^a-z0-9])gumloop(?:$|[^a-z0-9])/i],
    ['Lindy', /(?:^|[^a-z0-9])lindy(?:$|[^a-z0-9])/i],
    ['Firecrawl', /(?:^|[^a-z0-9])firecrawl(?:$|[^a-z0-9])/i],
    ['Claude', /(?:^|[^a-z0-9])claude(?:$|[^a-z0-9])/i],
    ['ChatGPT', /(?:^|[^a-z0-9])chatgpt(?:$|[^a-z0-9])/i],
    ['Notion', /(?:^|[^a-z0-9])notion(?:$|[^a-z0-9])/i],
    ['ClickUp', /(?:^|[^a-z0-9])clickup(?:$|[^a-z0-9])/i]
  ];
  const source = String(title || '') + ' ' + String(slug || '').replace(/-/g, ' ');
  const explicit = String(explicitTools || '').split(/[,|]/).map(value => value.trim()).filter(Boolean);
  if (explicit.length >= 2) return explicit.slice(0, 3);
  const matches = catalogue.map(([name, pattern]) => ({ name, index: source.search(pattern) }))
    .filter(item => item.index >= 0).sort((a, b) => a.index - b.index).map(item => item.name);
  return [...explicit, ...matches].filter((name, index, all) =>
    all.findIndex(item => item.toLowerCase() === name.toLowerCase()) === index).slice(0, 3);
}
function comparisonVisual(slug, title, explicitTools = '') {
  const isCost=slug==='gumloop-vs-make-vs-zapier-10000-ai-tasks';
  const tools=extractComparisonTools(slug,title,explicitTools);
  const labels=slug==='firecrawl-local-vs-firecrawl-blood-ai-agents' ? ['Firecrawl Local','Firecrawl Blood'] : (tools.length >= 2 ? tools : ['Tool A','Tool B','Tool C']);
  const rows=isCost ? labels.map((name,i)=>[name,['10k runs','10k ops','10k tasks'][i] || 'Usage varies',['credits','operations','tasks'][i] || 'check plan']) :
    labels.map((name,i)=>[name,['Primary workflow','Alternative workflow','Third option'][i] || 'Compare fit']);
  return node('div',{display:'flex',flexDirection:'column',width:440,padding:24,gap:18,borderRadius:24,backgroundColor:'#1E293B',border:'1px solid #334155',boxShadow:'0 12px 28px rgba(24,24,27,.08)'},[
    node('div',{display:'flex',justifyContent:'space-between',alignItems:'center'},[
      node('div',{fontSize:13,fontWeight:800,color:'#CBD5E1',letterSpacing:1},isCost?'10,000-RUN COST CHECK':'TOOL SHORTLIST'),
      node('div',{width:10,height:10,borderRadius:5,backgroundColor:'#16A34A'})
    ]),
    ...rows.map((row,i)=>node('div',{display:'flex',alignItems:'center',padding:'15px 16px',borderRadius:14,backgroundColor:i===0?'#F0FDF4':'#FAFAF9',border:'1px solid #E7E5E4',gap:12},[
      node('div',{display:'flex',width:34,height:34,borderRadius:10,backgroundColor:['#DCFCE7','#E0F2FE','#FEF3C7'][i],alignItems:'center',justifyContent:'center',fontSize:14,fontWeight:800,color:'#F8FAFC'},String(i+1)),
      node('div',{display:'flex',flexDirection:'column',flex:1,gap:4},[
        node('div',{fontSize:18,fontWeight:800,color:'#18181B'},row[0]),
        node('div',{fontSize:12,color:'#71717A'},row[2])
      ]),
      node('div',{fontSize:13,fontWeight:700,color:'#CBD5E1'},row[1])
    ]))
  ]);
}
function processVisual(slug) {
  const steps=slug==='lindy-ai-review-2027'?['Trigger','AI Agent','Human Review','Output']:['Connect','Set Trigger','Run Flow','Review'];
  return node('div',{display:'flex',flexDirection:'row',alignItems:'center',gap:10},steps.flatMap((label,i)=>[
    node('div',{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',width:118,height:118,borderRadius:24,backgroundColor:'#1E293B',border:'1px solid #334155',gap:10},[
      node('div',{display:'flex',width:38,height:38,borderRadius:19,alignItems:'center',justifyContent:'center',backgroundColor:['#DCFCE7','#DBEAFE','#FEF3C7','#F3E8FF'][i],color:'#18181B',fontSize:18,fontWeight:800},String(i+1)),
      node('div',{fontSize:13,fontWeight:800,color:'#F8FAFC',textAlign:'center'},label)
    ]),
    ...(i<3?[node('div',{fontSize:20,color:'#A1A1AA',fontWeight:800},'→')]:[])
  ]));
}
function coverSvg(slug,title,category,frontmatter = {}) {
  const style=styleFor(slug), headline=headlineFor(slug,title);
  if(style==='B') return posterRoot(1200,675,'#0F172A',[
    brandMark(true),
    node('div',{display:'flex',flexDirection:'row',alignItems:'center',justifyContent:'space-between',flex:1,marginTop:36},[
      node('div',{display:'flex',flexDirection:'column',gap:18,width:610},[
        node('div',{fontSize:14,fontWeight:800,letterSpacing:2,color:'#A1A1AA'},cleanText(category,28).toUpperCase()),
        node('div',{fontFamily:'Plus Jakarta Sans',fontSize:58,fontWeight:700,lineHeight:1.08,color:'#F8FAFC'},headline),
        node('div',{fontSize:17,color:'#A1A1AA'},'A clear, practical field guide')
      ]),
      mosaic(slug)
    ]),
    node('div',{fontSize:13,color:'#71717A',marginTop:'auto'},'techfind360.pages.dev')
  ],64);
  if(style==='A') return posterRoot(1200,675,'#0F172A',[
    node('div',{display:'flex',flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:20,border:'1px solid #E5E2DC',borderRadius:22,flex:1},[
      node('div',{display:'flex',flexDirection:'column',width:540,gap:22},[
        brandMark(true),
        node('div',{fontSize:13,fontWeight:800,letterSpacing:2,color:'#71717A'},'INDEPENDENT TOOL COMPARISON'),
        node('div',{fontFamily:'Plus Jakarta Sans',fontSize:54,fontWeight:700,lineHeight:1.08,color:'#F8FAFC'},headline),
        node('div',{fontSize:13,color:'#71717A',marginTop:'auto'},'techfind360.pages.dev')
      ]),
      comparisonVisual(slug,title,frontmatter.tools)
    ])
  ],28);
  if(style==='D') return posterRoot(1200,675,'#0F172A',[
    brandMark(true),
    node('div',{display:'flex',flexDirection:'column',gap:14,marginTop:36},[
      node('div',{fontSize:13,fontWeight:800,letterSpacing:2,color:'#CBD5E1'},'THE PROCESS, MADE CLEAR'),
      node('div',{fontFamily:'Plus Jakarta Sans',fontSize:54,fontWeight:700,lineHeight:1.08,color:'#F8FAFC'},headline)
    ]),
    node('div',{display:'flex',alignItems:'center',justifyContent:'center',marginTop:'auto',marginBottom:24},[processVisual(slug)]),
    node('div',{fontSize:13,color:'#94A3B8'},'techfind360.pages.dev')
  ],58);
  return posterRoot(1200,675,'#0F172A',[
    node('div',{display:'flex',flexDirection:'row',justifyContent:'space-between',alignItems:'center'},[
      brandMark(true),
      node('div',{fontSize:12,fontWeight:800,letterSpacing:2,color:'#94A3B8'},'AI TOOLS · EDITORIAL GUIDE')
    ]),
    node('div',{display:'flex',flexDirection:'column',justifyContent:'flex-end',flex:1,gap:18,maxWidth:900},[
      node('div',{fontSize:14,fontWeight:800,letterSpacing:2,color:'#94A3B8'},'A BRIGHTER WAY TO WORK'),
      node('div',{fontFamily:'Plus Jakarta Sans',fontSize:64,fontWeight:700,lineHeight:1.04,color:'#F8FAFC'},headline)
    ]),
    node('div',{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:36},[
      node('div',{fontSize:14,color:'#CBD5E1'},'Practical tools. Clear decisions.'),
      node('div',{fontSize:13,color:'#94A3B8'},'techfind360.pages.dev')
    ])
  ],64);
}
function insightSvg(title, insights, category) {
  const cards=insights.map((item,i)=>node('div',{display:'flex',alignItems:'center',width:'100%',minHeight:150,padding:'22px 26px',borderRadius:18,backgroundColor:'#172554',border:'1px solid #334155',gap:22},[
    node('div',{display:'flex',alignItems:'center',justifyContent:'center',width:52,height:52,borderRadius:26,backgroundColor:['#DCFCE7','#DBEAFE','#FEF3C7'][i],color:'#F8FAFC',fontSize:22,fontWeight:800},String(i+1)),
    node('div',{fontSize:22,lineHeight:1.3,fontWeight:700,color:'#E2E8F0',flex:1},item)
  ]));
  return posterRoot(1200,900,'#0F172A',[
    brandMark(true),
    node('div',{display:'flex',flexDirection:'column',gap:14,marginTop:42,marginBottom:28},[
      node('div',{fontSize:14,fontWeight:800,letterSpacing:2,color:'#94A3B8'},cleanText(category,30).toUpperCase()+' · KEY TAKEAWAYS'),
      node('div',{fontFamily:'Plus Jakarta Sans',fontSize:42,fontWeight:700,lineHeight:1.1,color:'#F8FAFC'},cleanText(title,78))
    ]),
    node('div',{display:'flex',flexDirection:'column',gap:18,flex:1},cards),
    node('div',{fontSize:13,color:'#94A3B8',marginTop:20},'techfind360.pages.dev')
  ],72);
}
function workflowSvg(title,steps,category) {
  const short=steps.slice(0,4).map((step)=>cleanText(step,120));
  const cards=short.map((step,i)=>node('div',{display:'flex',flexDirection:'column',alignItems:'flex-start',width:240,height:230,padding:22,borderRadius:20,backgroundColor:'#172554',border:'1px solid #334155',gap:18},[
    node('div',{display:'flex',alignItems:'center',justifyContent:'center',width:48,height:48,borderRadius:24,backgroundColor:['#DCFCE7','#DBEAFE','#FEF3C7','#F3E8FF'][i],fontSize:20,fontWeight:800,color:'#F8FAFC'},String(i+1)),
    node('div',{fontSize:18,fontWeight:700,lineHeight:1.25,color:'#E2E8F0'},wrapWords(step,18,4).join('\n'))
  ]));
  return posterRoot(1200,900,'#0F172A',[
    brandMark(true),
    node('div',{display:'flex',flexDirection:'column',gap:14,marginTop:42,marginBottom:34},[
      node('div',{fontSize:14,fontWeight:800,letterSpacing:2,color:'#94A3B8'},'A FOUR-STEP WORKFLOW'),
      node('div',{fontFamily:'Plus Jakarta Sans',fontSize:40,fontWeight:700,lineHeight:1.1,color:'#F8FAFC'},cleanText(title,72))
    ]),
    node('div',{display:'flex',flexDirection:'row',alignItems:'center',justifyContent:'space-between',flex:1},cards),
    node('div',{fontSize:13,color:'#94A3B8',marginTop:28},'techfind360.pages.dev')
  ],72);
}
function pinterestSvg(slug,title,category,insights) {
  const style=styleFor(slug);
  const palette={bg:'#0F172A',fg:'#F8FAFC',muted:'#CBD5E1',accent:'#34D399'};
  return posterRoot(1000,1500,palette.bg,[
    brandMark(style==='B'),
    node('div',{display:'flex',flexDirection:'column',gap:24,marginTop:170},[
      node('div',{fontSize:15,fontWeight:800,letterSpacing:2,color:palette.accent},cleanText(category,28).toUpperCase()+' · TECHFIND360'),
      node('div',{fontFamily:'Plus Jakarta Sans',fontSize:58,fontWeight:700,lineHeight:1.08,color:palette.fg},headlineFor(slug,title))
    ]),
    node('div',{display:'flex',flexDirection:'column',gap:26,marginTop:70},insights.map((item,i)=>node('div',{display:'flex',gap:18,alignItems:'flex-start'},[
      node('div',{width:14,height:14,borderRadius:7,backgroundColor:palette.accent,marginTop:8}),
      node('div',{fontSize:23,fontWeight:650,lineHeight:1.32,color:palette.fg,flex:1},wrapWords(item,42,2).join(' '))
    ]))),
    node('div',{display:'flex',flexDirection:'column',marginTop:'auto',gap:16},[
      node('div',{height:1,backgroundColor:style==='B'?'#3F3F46':'#E7E5E4'}),
      node('div',{fontSize:15,color:palette.muted},'techfind360.pages.dev')
    ])
  ],72);
}
let posterFontsPromise;
async function loadPosterFonts() {
  if (!posterFontsPromise) posterFontsPromise = fs.readFile(new URL('../assets/fonts/PlusJakartaSans-Bold.ttf.b64', import.meta.url), 'utf8')
    .then((jakarta) => [{ name: 'Plus Jakarta Sans', data: Buffer.from(jakarta.trim(), 'base64'), weight: 700, style: 'normal' }]);
  return posterFontsPromise;
}
async function renderPoster(layout, outputPath, width, height) {
  const svg=await satori(layout,{width,height,fonts:await loadPosterFonts()});
  const png=Buffer.from(new Resvg(svg,{fitTo:{mode:'width',value:width}}).render().asPng());
  await fs.mkdir(path.dirname(outputPath),{recursive:true});
  await sharp(png).png({compressionLevel:8,adaptiveFiltering:true,palette:false}).toFile(outputPath);
  const [stat,metadata]=await Promise.all([fs.stat(outputPath),sharp(outputPath).metadata()]);
  if(metadata.format!=='png'||metadata.width!==width||metadata.height!==height||stat.size<=MIN_BYTES) throw new Error('Poster failed validation: '+outputPath+' ('+stat.size+' bytes, '+metadata.width+'x'+metadata.height+')');
}

function figure(image, alt, caption, width, height) {
  return '<figure class="editorial-figure"><img src="' + image + '" alt="' + escapeHtml(alt) + '" width="' + width + '" height="' + height + '" loading="lazy" /><figcaption>' + caption + '</figcaption></figure>';
}
function normalizeInternalLinks(markdown, titleBySlug) {
  let body = String(markdown || '');
  body = body.replace(/\[([^\]]+)\]\((\/guides\/([a-z0-9-]+)\/?)(?:#[^)]+)?\)/g, (whole, label, href, slug) => {
    const natural = titleBySlug.get(slug) || slug.replace(/-/g, ' ');
    const cleanLabel = String(label).trim();
    return '[' + ((cleanLabel === href || cleanLabel === slug || cleanLabel.startsWith('/guides/')) ? natural : cleanLabel) + '](' + href + ')';
  });
  body = body.replace(/(^|\s)\/guides\/([a-z0-9-]+)\/?(?=$|[\s,.;!?])/gm, (whole, prefix, slug) => {
    const natural = titleBySlug.get(slug) || slug.replace(/-/g, ' ');
    return prefix + '[' + natural + '](/guides/' + slug + '/)';
  });
  return body;
}
async function updateGuideMarkdown(root, file, posterData, titleBySlug) {
  const fullPath = path.join(root, 'src/content/guides', file);
  const source = await fs.readFile(fullPath, 'utf8');
  const fm = readFrontmatter(source);
  const title = fm.title || file.replace(/\.md$/i, '').replace(/-/g, ' ');
  let front = fm.raw;
  front = setFrontmatterValue(front, 'coverImage', posterData.coverImage);
  front = setFrontmatterValue(front, 'coverAlt', posterData.coverAlt || 'Editorial graphic about ' + title + '.');
  front = setFrontmatterValue(front, 'coverCaption', posterData.creditUrl ? posterData.creditText : '');
  front = setFrontmatterValue(front, 'proofImage', posterData.insightImage);
  front = setFrontmatterValue(front, 'insightImage', posterData.insightImage);
  front = setFrontmatterValue(front, 'workflowImage', posterData.workflowImage);
  front = setFrontmatterValue(front, 'pinterestImage', posterData.pinterestImage);
  front = setFrontmatterValue(front, 'photoCredit', posterData.creditText || '');
  front = setFrontmatterValue(front, 'photoCreditUrl', posterData.creditUrl);
  front = setFrontmatterValue(front, 'photoLicenseUrl', posterData.licenseUrl);
  front = setFrontmatterValue(front, 'visualCount', 4);
  let body = source.replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, '');
  body = body.replace(/<figure\b[\s\S]*?<\/figure>/gi, '').replace(/\n{3,}/g, '\n\n').trim();
  body = normalizeInternalLinks(body, titleBySlug);
  body = body.split('BLUF:').join('Quick answer: ')
    .split('Verified Facts & Editorial Judgement').join('What we checked & our take')
    .split('Editorial note: ').join('')
    .split(' — ').join('. ');
  const credit = posterData.creditUrl && posterData.creditText
    ? 'Photo by <a href="' + escapeHtml(posterData.creditUrl) + '" rel="nofollow noopener noreferrer">' + escapeHtml(posterData.creditText) + '</a>' + (posterData.licenseUrl ? ' · <a href="' + escapeHtml(posterData.licenseUrl) + '" rel="nofollow noopener noreferrer">licence</a>.' : '.')
    : '';
  const insights = figure(posterData.insightImage, 'Three key takeaways from ' + title, 'Three takeaways from the guide.' + (credit ? ' ' + credit : ''), 1200, 900);
  const workflow = figure(posterData.workflowImage, 'Four real steps from ' + title, 'A four-step workflow drawn from the article.' + (credit ? ' ' + credit : ''), 1200, 900);
  const firstHeading = body.search(/^##\s+/m);
  if (firstHeading >= 0) {
    const nextHeading = body.indexOf('\n## ', firstHeading + 4);
    const at = nextHeading >= 0 ? nextHeading : body.length;
    body = body.slice(0, at) + '\n\n' + insights + '\n\n' + body.slice(at);
  } else body += '\n\n' + insights;
  const finalSection = body.search(/^##\s+(?:Frequently Asked Questions?|Conclusion|Verdict|Final thoughts)/im);
  if (finalSection >= 0) body = body.slice(0, finalSection) + workflow + '\n\n' + body.slice(finalSection);
  else body += '\n\n' + workflow;
  body = body.replace(/\n{3,}/g, '\n\n').trim();
  await fs.writeFile(fullPath, '---\n' + front.trim() + '\n---\n\n' + body + '\n', 'utf8');
}
export async function generateArticleVisuals({ root = process.cwd(), slug, title, markdown = '', category = 'AI Guides', description = '', tools = '' }) {
  if (!/^[a-z0-9-]{2,72}$/.test(slug)) throw new Error('Invalid guide slug: ' + slug);
  const guideTitle=cleanText(title||slug.replace(/-/g,' '),160);
  const folder=path.join(root,'public/images/generated',slug);
  await fs.mkdir(folder,{recursive:true});
  const sourceDir=path.join(root,'assets/generated-photos',slug);
  await fs.mkdir(sourceDir,{recursive:true});
  const photoPath=path.join(root,'public/images/guides',slug+'.jpg');
  let sourceInfo=null;
  try {
    const cached=JSON.parse(await fs.readFile(path.join(sourceDir,'source.json'),'utf8'));
    const stat=await fs.stat(photoPath);
    const metadata=await sharp(photoPath).metadata();
    if(stat.size>10*1024&&metadata.width>=1200&&metadata.height>=675&&cached.provider&&cached.provider!=='Satori editorial poster') sourceInfo=cached;
  } catch {}
  if(!sourceInfo) {
    sourceInfo=await choosePhoto(root,slug,guideTitle,description,photoPath).catch(error=>{console.warn('Photo tier skipped for '+slug+': '+error.message);return null;});
    if(sourceInfo) await fs.writeFile(path.join(sourceDir,'source.json'),JSON.stringify(sourceInfo,null,2)+'\n');
  }
  if(!sourceInfo) sourceInfo={provider:'Satori editorial poster',license:'Original artwork',creator:'TechFind360',sourceUrl:'',licenseUrl:'',credit:''};
  await fs.writeFile(path.join(sourceDir,'source.json'),JSON.stringify(sourceInfo,null,2)+'\n');
  const photoInfo=sourceInfo.provider!=='Satori editorial poster'?sourceInfo:null;
  if(photoInfo) await fs.copyFile(photoPath,path.join(sourceDir,'source.jpg'));
  const takeaways=extractTakeaways(markdown,guideTitle);
  const steps=slug==='firecrawl-local-vs-firecrawl-blood-ai-agents' ? ['Allowlist URLs','Fetch public HTML','Extract clean text','Limit MCP access'] : extractWorkflowSteps(markdown);
  const posterTitle=headlineFor(slug,guideTitle);
  const coverImage=photoInfo ? '/images/guides/'+slug+'.jpg' : '/images/generated/'+slug+'/cover-poster.png';
  const insightImage='/images/generated/'+slug+'/insight-poster.png';
  const workflowImage='/images/generated/'+slug+'/workflow-poster.png';
  const pinterestImage='/images/generated/'+slug+'/pinterest-poster.png';
  await Promise.all([
    renderPoster(coverSvg(slug,guideTitle,category,{ tools }),path.join(folder,'cover-poster.png'),1200,675),
    renderPoster(insightSvg(posterTitle,takeaways,category),path.join(folder,'insight-poster.png'),1200,900),
    renderPoster(workflowSvg(posterTitle,steps,category),path.join(folder,'workflow-poster.png'),1200,900),
    renderPoster(pinterestSvg(slug,guideTitle,category,takeaways),path.join(folder,'pinterest-poster.png'),1000,1500)
  ]);
  const coverAlt=styleFor(slug)==='A'?'High-contrast cobalt and emerald comparison cover for '+headlineFor(slug)+'.':
    styleFor(slug)==='B'?'Dark geometric node mosaic representing '+headlineFor(slug,guideTitle)+'.':
    styleFor(slug)==='D'?'Warm editorial process strip showing four steps for '+headlineFor(slug,guideTitle)+'.':
    'Bright ivory editorial feature card about '+headlineFor(slug,guideTitle)+'.';
  const finalCoverAlt=photoInfo ? 'Natural editorial photograph for '+guideTitle+'.' : 'High-contrast magazine cover about '+headlineFor(slug,guideTitle)+'.';
  return {coverImage,insightImage,workflowImage,pinterestImage,creditText:sourceInfo.credit,creditUrl:sourceInfo.sourceUrl||'',licenseUrl:sourceInfo.licenseUrl||'',takeaways,steps,verdict:extractVerdict(markdown,description,guideTitle),sourceInfo,coverAlt:finalCoverAlt};
}
export async function backfillAllGuides({ root = process.cwd(), force = false, onlySlug = '' } = {}) {
  const directory = path.join(root, 'src/content/guides');
  const files = (await fs.readdir(directory)).filter((file) => file.endsWith('.md')).sort().filter((file) => !onlySlug || file === onlySlug + '.md');
  const titleBySlug = new Map();
  const seenPhotoSources = new Set();
  for (const file of files) {
    const slug = file.replace(/\.md$/i, '');
    const full = path.join(directory, file);
    const source = await fs.readFile(full, 'utf8');
    const fm = readFrontmatter(source);
    const title = fm.title || slug.replace(/-/g, ' ');
    const outputDir = path.join(root, 'public/images/generated', slug);
    const sourceDir = path.join(root, 'assets/generated-photos', slug);
    const sourcePhoto = path.join(sourceDir, 'source.jpg');
    const sourceMeta = path.join(sourceDir, 'source.json');
    const stockPhotoPath = path.join(root, 'public/images/stock', slug + '.jpg');

    let cachedSource = null;
    try { cachedSource = JSON.parse(await fs.readFile(sourceMeta, 'utf8')); } catch {}
    const replaceGraphicSource = force || Boolean(COVER_STYLES[slug]);
    if (replaceGraphicSource) {
      await Promise.all([fs.rm(sourcePhoto,{force:true}),fs.rm(sourceMeta,{force:true}),fs.rm(stockPhotoPath,{force:true})]);
    }

    const names = ['cover-poster.png', 'insight-poster.png', 'workflow-poster.png', 'pinterest-poster.png'];
    let complete = true;
    for (const name of names) {
      try { const stat = await fs.stat(path.join(outputDir, name)); if (stat.size <= MIN_BYTES) complete = false; }
      catch { complete = false; }
    }
    const current = readFrontmatter(source);
    const hasRefs = current.raw.includes('pinterestImage:') && current.raw.includes('workflowImage:') &&
      current.raw.includes('photoLicenseUrl:') &&
      (current.coverImage === '/images/generated/' + slug + '/cover-poster.png' || current.coverImage === '/images/guides/' + slug + '.jpg');
    if (complete && hasRefs && !force && !COVER_STYLES[slug]) {
      if (cachedSource?.sourceUrl) seenPhotoSources.add(cachedSource.sourceUrl);
      console.log('Poster set already complete for ' + slug);
      continue;
    }

    const generated = await generateArticleVisuals({ root, slug, title, markdown: source, category: fm.category, description: fm.description, tools: fm.tools });
    
    await updateGuideMarkdown(root, file, generated, titleBySlug);
    console.log('Generated four editorial posters for ' + slug + ' (' + styleFor(slug) + ' graphic style).');
  }
  console.log('Visual backfill completed for ' + files.length + ' guide(s).');
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const all = process.argv.includes('--all'), force = process.argv.includes('--force');
  const at = process.argv.indexOf('--slug'), slug = at >= 0 ? process.argv[at + 1] : '';
  if (!all && !slug) { console.error('Usage: node scripts/generate-visuals.mjs --all [--force] | --slug <slug> [--force]'); process.exit(2); }
  await backfillAllGuides({ force, onlySlug: slug });
}
