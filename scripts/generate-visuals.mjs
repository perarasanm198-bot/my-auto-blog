import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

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
  return { raw, title: get('title'), description: get('description'), category: get('category') || 'AI Guides', coverImage: get('coverImage') };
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
  return { provider: 'Gemini', license: 'AI-generated', creator: 'TechFind360', sourceUrl: '', credit: 'AI-generated editorial photography' };
}
async function pexelsPhoto(query, destination) {
  const key = process.env.PEXELS_API_KEY;
  if (!key) throw new Error('PEXELS_API_KEY not configured');
  const data = await jsonRequest('https://api.pexels.com/v1/search?query=' + encodeURIComponent(query) + '&orientation=landscape&per_page=12', {
    headers: { Authorization: key, 'User-Agent': 'TechFind360 Editorial Visual Bot/1.0' }
  });
  const photo = (data.photos || []).find((item) => item.src?.landscape || item.src?.large);
  if (!photo) throw new Error('Pexels returned no landscape photographs.');
  await downloadImage(photo.src.landscape || photo.src.large, destination);
  const creator = photo.photographer || 'Pexels photographer';
  return { provider: 'Pexels', license: 'Pexels License', licenseUrl: 'https://www.pexels.com/license/', creator, sourceUrl: photo.url || 'https://www.pexels.com/', credit: 'Photo by ' + creator + ' via Pexels' };
}
async function unsplashPhoto(query, destination) {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) throw new Error('UNSPLASH_ACCESS_KEY not configured');
  const data = await jsonRequest('https://api.unsplash.com/search/photos?query=' + encodeURIComponent(query) + '&orientation=landscape&per_page=12&content_filter=high', {
    headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' }
  });
  const photo = (data.results || []).find((item) => item.urls?.regular);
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
  const query = 'sunlit minimalist desk laptop workspace';
  const prompt = [
    'Create a premium realistic editorial photograph for a technology publication about: ' + title + '.',
    'Show a warm sunlit minimalist desk workspace with a laptop, clean modern desk, morning window light and natural wood.',
    'Keep topic-specific objects subtle and believable: ' + query + '. Warm ivory, natural wood and restrained neutral charcoal accents.',
    'Landscape 16:9 composition, subject on the right and calm negative space on the left.',
    'Strictly NO text, letters, numbers, logos, labels, watermarks or UI screenshots.'
  ].join(' ');
  try { return await geminiPhoto(prompt, destination); }
  catch (error) { console.warn('Gemini photo fallback for ' + slug + ': ' + error.message); }
  if (process.env.PEXELS_API_KEY) {
    try { return await pexelsPhoto('sunlit minimalist desk laptop workspace', destination); }
    catch (error) { console.warn('Pexels photo fallback for ' + slug + ': ' + error.message); }
  }
  if (process.env.UNSPLASH_ACCESS_KEY) {
    try { return await unsplashPhoto('sunlit minimalist desk laptop workspace', destination); }
    catch (error) { console.warn('Unsplash photo fallback for ' + slug + ': ' + error.message); }
  }
  try { return await openversePhoto('sunlit minimalist desk laptop workspace', destination, slug); }
  catch (error) { console.warn('Openverse photo fallback for ' + slug + ': ' + error.message); }
  return stockPhoto(root, slug, destination);
}
function badgeSvg(category, x = 72, y = 66) {
  const label = 'TECHFIND360  ·  ' + cleanText(category, 30).toUpperCase();
  const estimatedWidth = [...label].reduce((sum, char) => sum + ('MW@#%&'.includes(char) ? 12 : "il.,'!:;|".includes(char) ? 5 : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.includes(char) ? 10 : 8), 0);
  const width = Math.ceil(estimatedWidth + 64);
  return '<rect x="' + x + '" y="' + y + '" width="' + width + '" height="42" rx="21" fill="#F8FAF4" fill-opacity=".96"/>' +
    '<text x="' + (x + 22) + '" y="' + (y + 27) + '" fill="#263238" font-family="DejaVu Sans,Arial,sans-serif" font-size="16" font-weight="700" letter-spacing=".5">' + xml(label) + '</text>';
}
function photoFooter(credit, width, y) {
  return '<text x="' + width + '" y="' + y + '" text-anchor="end" fill="#F8FAF4" fill-opacity=".82" font-family="DejaVu Sans,Arial,sans-serif" font-size="12">' + xml(cleanText(credit, 90)) + '</text>';
}
function coverSvg(title, category, verdict, credit) {
  const layout = wrapSvgText(title, 1048, 55, 3);
  const titleSvg = layout.lines.map((line, i) => '<text x="76" y="' + (380 + i * 68) + '" fill="#FFFFFF" font-family="DejaVu Serif,Georgia,serif" font-size="' + layout.fontSize + '" font-weight="700">' + xml(line) + '</text>').join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">' +
    '<defs><linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#172027" stop-opacity=".28"/><stop offset=".34" stop-color="#172027" stop-opacity=".52"/><stop offset="1" stop-color="#101820" stop-opacity=".94"/></linearGradient><linearGradient id="edge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#101820" stop-opacity=".58"/><stop offset=".8" stop-color="#101820" stop-opacity="0"/></linearGradient></defs>' +
    '<rect width="1200" height="675" fill="url(#scrim)"/><rect width="1200" height="675" fill="url(#edge)"/>' + badgeSvg(category, 76, 62) +
    '<text x="76" y="310" fill="#D9E2E8" font-family="DejaVu Sans,Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="3">THE PRACTICAL FIELD GUIDE</text>' +
    titleSvg + '<rect x="76" y="590" width="82" height="8" rx="4" fill="#8FB6A4"/>' +
    '<text x="76" y="635" fill="#F8FAF4" font-family="DejaVu Sans,Arial,sans-serif" font-size="19">' + xml(wrapWords(verdict, 105, 1)[0] || '') + '</text>' +
    photoFooter(credit, 1124, 652) + '</svg>';
}
function insightSvg(title, insights, category, credit) {
  const cards = insights.map((item, i) => {
    const y = 366 + i * 160, lines = wrapWords(item, 51, 2);
    return '<rect x="86" y="' + y + '" width="1028" height="132" rx="20" fill="#082B20" fill-opacity=".86" stroke="#A7F3D0" stroke-opacity=".62" stroke-width="2"/>' +
      '<circle cx="139" cy="' + (y + 65) + '" r="25" fill="#14532D"/><text x="139" y="' + (y + 73) + '" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans,Arial,sans-serif" font-size="22" font-weight="700">' + (i + 1) + '</text>' +
      lines.map((line, j) => '<text x="190" y="' + (y + 57 + j * 34) + '" fill="#F8FAF4" font-family="DejaVu Sans,Arial,sans-serif" font-size="25" font-weight="650">' + xml(line) + '</text>').join('');
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">' +
    '<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#062B1D" stop-opacity=".6"/><stop offset="1" stop-color="#031B13" stop-opacity=".86"/></linearGradient></defs>' +
    '<rect width="1200" height="900" fill="url(#shade)"/>' + badgeSvg(category, 76, 58) +
    '<text x="76" y="210" fill="#A7F3D0" font-family="DejaVu Sans,Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="3">THE TAKEAWAYS</text>' +
    wrapSvgText(title, 1048, 38, 3).lines.map((line, i) => '<text x="76" y="' + (255 + i * 43) + '" fill="#FFFFFF" font-family="DejaVu Serif,Georgia,serif" font-size="' + wrapSvgText(title, 1048, 38, 3).fontSize + '" font-weight="700">' + xml(line) + '</text>').join('') +
    cards + photoFooter(credit, 1124, 866) + '</svg>';
}
function workflowSvg(title, steps, category, credit) {
  const positions = [[76, 282], [622, 282], [76, 494], [622, 494]];
  const cards = steps.map((step, i) => {
    const x = positions[i][0], y = positions[i][1], lines = wrapWords(step, 34, 3);
    return '<rect x="' + x + '" y="' + y + '" width="502" height="166" rx="19" fill="#F8FAF4" fill-opacity=".95" stroke="#D1FAE5" stroke-width="2"/>' +
      '<circle cx="' + (x + 48) + '" cy="' + (y + 47) + '" r="27" fill="#14532D"/>' +
      '<text x="' + (x + 48) + '" y="' + (y + 55) + '" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans,Arial,sans-serif" font-size="22" font-weight="700">' + (i + 1) + '</text>' +
      lines.map((line, j) => '<text x="' + (x + 94) + '" y="' + (y + 60 + j * 31) + '" fill="#14251C" font-family="DejaVu Sans,Arial,sans-serif" font-size="23" font-weight="650">' + xml(line) + '</text>').join('');
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">' +
    '<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#062B1D" stop-opacity=".65"/><stop offset="1" stop-color="#031B13" stop-opacity=".86"/></linearGradient></defs>' +
    '<rect width="1200" height="900" fill="url(#shade)"/>' + badgeSvg(category, 76, 58) +
    '<text x="76" y="208" fill="#A7F3D0" font-family="DejaVu Sans,Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="3">A WORKFLOW YOU CAN FOLLOW</text>' +
    '<text x="76" y="252" fill="#FFFFFF" font-family="DejaVu Serif,Georgia,serif" font-size="38" font-weight="700">' + xml(wrapWords(title, 54, 1)[0] || title) + '</text>' +
    cards + '<text x="600" y="748" text-anchor="middle" fill="#A7F3D0" font-family="DejaVu Sans,Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="2">DO THE WORK · REVIEW THE RESULT</text>' +
    photoFooter(credit, 1124, 866) + '</svg>';
}
function pinterestSvg(title, category, insights, verdict, credit) {
  const lines = wrapWords(title, 25, 6);
  const headline = lines.map((line, i) => '<text x="72" y="' + (618 + i * 62) + '" fill="#FFFFFF" font-family="DejaVu Serif,Georgia,serif" font-size="49" font-weight="700">' + xml(line) + '</text>').join('');
  const points = insights.map((item, i) => {
    const y = 1070 + i * 91, line = wrapWords(item, 43, 1)[0] || item;
    return '<circle cx="96" cy="' + (y - 7) + '" r="7" fill="#34D399"/><text x="122" y="' + y + '" fill="#F8FAF4" font-family="DejaVu Sans,Arial,sans-serif" font-size="21">' + xml(line) + '</text>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1500" viewBox="0 0 1000 1500">' +
    '<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#062B1D" stop-opacity=".24"/><stop offset=".38" stop-color="#062B1D" stop-opacity=".25"/><stop offset="1" stop-color="#031B13" stop-opacity=".98"/></linearGradient></defs>' +
    '<rect width="1000" height="1500" fill="url(#shade)"/><rect x="72" y="76" width="390" height="48" rx="24" fill="#F8FAF4"/>' +
    '<text x="96" y="108" fill="#12452D" font-family="DejaVu Sans,Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="1">TECHFIND360 · ' + xml(cleanText(category, 20).toUpperCase()) + '</text>' +
    '<text x="72" y="540" fill="#A7F3D0" font-family="DejaVu Sans,Arial,sans-serif" font-size="18" font-weight="700" letter-spacing="3">THE PRACTICAL GUIDE</text>' +
    headline + '<rect x="72" y="1012" width="92" height="8" rx="4" fill="#34D399"/>' +
    '<text x="72" y="1060" fill="#A7F3D0" font-family="DejaVu Sans,Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="2">3 THINGS TO REMEMBER</text>' +
    points + '<text x="72" y="1396" fill="#F8FAF4" font-family="DejaVu Sans,Arial,sans-serif" font-size="20" font-weight="700">READ THE FULL GUIDE</text>' +
    '<text x="72" y="1440" fill="#D1FAE5" font-family="DejaVu Sans,Arial,sans-serif" font-size="15">' + xml(wrapWords(verdict, 85, 1)[0] || '') + '</text>' +
    '<text x="928" y="1474" text-anchor="end" fill="#F8FAF4" fill-opacity=".78" font-family="DejaVu Sans,Arial,sans-serif" font-size="11">' + xml(cleanText(credit, 80)) + '</text></svg>';
}
async function renderPoster(photoPath, svg, outputPath, width, height, blur = 0) {
  let background = sharp(photoPath).rotate().resize(width, height, { fit: 'cover', position: 'attention' });
  if (blur) background = background.blur(blur);
  await background.composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .png({ compressionLevel: 8, adaptiveFiltering: true, palette: false }).toFile(outputPath);
  const [stat, metadata] = await Promise.all([fs.stat(outputPath), sharp(outputPath).metadata()]);
  if (metadata.format !== 'png' || metadata.width !== width || metadata.height !== height || stat.size <= MIN_BYTES) {
    throw new Error('Poster failed validation: ' + outputPath + ' (' + stat.size + ' bytes, ' + metadata.width + 'x' + metadata.height + ')');
  }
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
  front = setFrontmatterValue(front, 'coverAlt', 'Sunlit editorial poster for ' + title);
  front = setFrontmatterValue(front, 'coverCaption', 'A topic-matched editorial photo and practical takeaway. ' + posterData.creditText + '.');
  front = setFrontmatterValue(front, 'proofImage', posterData.insightImage);
  front = setFrontmatterValue(front, 'insightImage', posterData.insightImage);
  front = setFrontmatterValue(front, 'workflowImage', posterData.workflowImage);
  front = setFrontmatterValue(front, 'pinterestImage', posterData.pinterestImage);
  front = setFrontmatterValue(front, 'photoCredit', posterData.creditText);
  front = setFrontmatterValue(front, 'photoCreditUrl', posterData.creditUrl);
  front = setFrontmatterValue(front, 'photoLicenseUrl', posterData.licenseUrl);
  front = setFrontmatterValue(front, 'visualCount', 4);
  let body = source.replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, '');
  body = body.replace(/<figure\b[\s\S]*?<\/figure>/gi, '').replace(/\n{3,}/g, '\n\n').trim();
  body = normalizeInternalLinks(body, titleBySlug);
  const credit = posterData.creditUrl
    ? 'Photo credit: <a href="' + escapeHtml(posterData.creditUrl) + '" rel="nofollow noopener noreferrer">' + escapeHtml(posterData.creditText) + '</a>' + (posterData.licenseUrl ? ' · <a href="' + escapeHtml(posterData.licenseUrl) + '" rel="nofollow noopener noreferrer">photo licence</a>.' : '.')
    : 'Photo credit: ' + escapeHtml(posterData.creditText) + (posterData.licenseUrl ? ' · <a href="' + escapeHtml(posterData.licenseUrl) + '" rel="nofollow noopener noreferrer">photo licence</a>.' : '.');
  const insights = figure(posterData.insightImage, 'Three key takeaways from ' + title, 'Three takeaways from the guide. ' + credit, 1200, 900);
  const workflow = figure(posterData.workflowImage, 'Four real steps from ' + title, 'A four-step workflow drawn from the article. ' + credit, 1200, 900);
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
export async function generateArticleVisuals({ root = process.cwd(), slug, title, markdown = '', category = 'AI Guides', description = '' }) {
  if (!/^[a-z0-9-]{2,72}$/.test(slug)) throw new Error('Invalid guide slug: ' + slug);
  const guideTitle = cleanText(title || slug.replace(/-/g, ' '), 160);
  const folder = path.join(root, 'public/images/generated', slug);
  await fs.mkdir(folder, { recursive: true });
  const sourceDir = path.join(root, 'assets/generated-photos', slug);
  const sourcePath = path.join(sourceDir, 'source.jpg');
  const sourceInfoPath = path.join(sourceDir, 'source.json');
  let sourceInfo;
  try { sourceInfo = JSON.parse(await fs.readFile(sourceInfoPath, 'utf8')); } catch {}
  let usableSource = false;
  try { const metadata = await sharp(sourcePath).metadata(); usableSource = metadata.width >= 320 && metadata.height >= 220; } catch {}
  if (!usableSource) {
    await fs.mkdir(sourceDir, { recursive: true });
    sourceInfo = await choosePhoto(root, slug, guideTitle, description, sourcePath);
    if (['Openverse', 'Gemini'].includes(sourceInfo.provider)) {
      await fs.mkdir(path.join(root, 'public/images/stock'), { recursive: true });
      try { await fs.copyFile(sourcePath, path.join(root, 'public/images/stock', slug + '.jpg')); } catch {}
    }
    await fs.writeFile(sourceInfoPath, JSON.stringify(sourceInfo, null, 2) + '\n');
  }
  const creditText = sourceInfo?.credit || 'TechFind360 editorial photo';
  const creditUrl = sourceInfo?.sourceUrl || '';
  const licenseUrl = sourceInfo?.licenseUrl || '';
  const takeaways = extractTakeaways(markdown, guideTitle);
  const steps = extractWorkflowSteps(markdown);
  const verdict = extractVerdict(markdown, description, guideTitle);
  const coverImage = '/images/generated/' + slug + '/cover-poster.png';
  const insightImage = '/images/generated/' + slug + '/insight-poster.png';
  const workflowImage = '/images/generated/' + slug + '/workflow-poster.png';
  const pinterestImage = '/images/generated/' + slug + '/pinterest-poster.png';
  await Promise.all([
    renderPoster(sourcePath, coverSvg(guideTitle, category, verdict, creditText), path.join(folder, 'cover-poster.png'), 1200, 675),
    renderPoster(sourcePath, insightSvg(guideTitle, takeaways, category, creditText), path.join(folder, 'insight-poster.png'), 1200, 900, 0.8),
    renderPoster(sourcePath, workflowSvg(guideTitle, steps, category, creditText), path.join(folder, 'workflow-poster.png'), 1200, 900, 1.2),
    renderPoster(sourcePath, pinterestSvg(guideTitle, category, takeaways, verdict, creditText), path.join(folder, 'pinterest-poster.png'), 1000, 1500)
  ]);
  return { coverImage, insightImage, workflowImage, pinterestImage, creditText, creditUrl, licenseUrl, takeaways, steps, verdict, sourceInfo };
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
    const duplicateOpenversePhoto = cachedSource?.provider === 'Openverse' &&
      cachedSource.sourceUrl && seenPhotoSources.has(cachedSource.sourceUrl);
    const recheckOpenversePhoto = cachedSource?.provider === 'Openverse';
    if (duplicateOpenversePhoto || recheckOpenversePhoto) {
      await Promise.all([
        fs.rm(sourcePhoto, { force: true }),
        fs.rm(sourceMeta, { force: true }),
        fs.rm(stockPhotoPath, { force: true })
      ]);
      console.log('Replacing repeated Openverse source photo for ' + slug + ': ' + cachedSource.sourceUrl);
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
      current.coverImage === '/images/generated/' + slug + '/cover-poster.png';
    if (complete && hasRefs && !force && !duplicateOpenversePhoto && !recheckOpenversePhoto) {
      if (cachedSource?.sourceUrl) seenPhotoSources.add(cachedSource.sourceUrl);
      console.log('Poster set already complete for ' + slug);
      continue;
    }

    const generated = await generateArticleVisuals({ root, slug, title, markdown: source, category: fm.category, description: fm.description });
    if (generated.sourceInfo?.sourceUrl) seenPhotoSources.add(generated.sourceInfo.sourceUrl);
    await updateGuideMarkdown(root, file, generated, titleBySlug);
    console.log('Generated four editorial posters for ' + slug + ' (' + (generated.sourceInfo?.provider || 'fallback') + ').');
  }
  console.log('Visual backfill completed for ' + files.length + ' guide(s).');
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const all = process.argv.includes('--all'), force = process.argv.includes('--force');
  const at = process.argv.indexOf('--slug'), slug = at >= 0 ? process.argv[at + 1] : '';
  if (!all && !slug) { console.error('Usage: node scripts/generate-visuals.mjs --all [--force] | --slug <slug> [--force]'); process.exit(2); }
  await backfillAllGuides({ force, onlySlug: slug });
}
