import fs from 'node:fs/promises';
import path from 'node:path';
import { generateSocialPack } from './social-pack.mjs';

const apiKey = process.env.DEVTO_API_KEY;
const site = (process.env.SITE_URL || 'https://techfind360.pages.dev').replace(/\/+$/, '');
const force = process.argv.includes('--force');
const slugIndex = process.argv.indexOf('--slug');
const requestedSlug = slugIndex >= 0 ? process.argv[slugIndex + 1] || '' : '';
if (requestedSlug && !/^[a-z0-9-]{2,72}$/.test(requestedSlug)) throw new Error('Invalid --slug value.');
const guidesDir = path.join(process.cwd(), 'src/content/guides');
const exportDir = path.join(process.cwd(), 'social-export');
const logPath = path.join(process.cwd(), 'src/data/distribution-log.json');

if (!apiKey) {
  console.log('DEVTO_API_KEY is not configured; skipping Dev.to backfill without failing CI.');
  process.exit(0);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const retryDelayMs = (header, attempt) => {
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 120000);
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.min(Math.max(date - Date.now(), 1000), 120000);
  }
  return [10000, 30000, 60000][attempt - 1] || 60000;
};
const request = async (url, options = {}) => {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json', ...(options.headers || {}) },
        signal: AbortSignal.timeout(30000)
      });
      if (response.ok) return response.json();
      const body = await response.text();
      if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 4) {
        throw new Error('Dev.to HTTP ' + response.status + ': ' + body.slice(0, 400));
      }
      const waitMs = retryDelayMs(response.headers.get('retry-after'), attempt);
      console.warn('Dev.to HTTP ' + response.status + '; retrying request in ' + Math.ceil(waitMs / 1000) + 's (attempt ' + attempt + '/4).');
      await sleep(waitMs);
    } catch (error) {
      if (attempt === 4 || !/fetch failed|network|timeout|aborted/i.test(error.message)) throw error;
      const waitMs = retryDelayMs('', attempt);
      console.warn('Dev.to network error; retrying in ' + Math.ceil(waitMs / 1000) + 's (attempt ' + attempt + '/4): ' + error.message);
      await sleep(waitMs);
    }
  }
  throw new Error('Dev.to request exhausted its retry budget.');
};
let log = { articles: {} };
try { log = JSON.parse(await fs.readFile(logPath, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
log.articles ||= {};

const guides = (await fs.readdir(guidesDir)).filter((file) => file.endsWith('.md') && (!requestedSlug || file === requestedSlug + '.md')).sort();
if (requestedSlug && !guides.length) throw new Error('Requested guide not found: ' + requestedSlug);
let published = [];
for (let page = 1; page <= 20; page++) {
  const batch = await request('https://dev.to/api/articles/me/published?per_page=100&page=' + page, { headers: {} });
  if (!Array.isArray(batch)) throw new Error('Dev.to published-article endpoint returned an unexpected payload.');
  published.push(...batch);
  if (batch.length < 100) break;
}
console.log('Loaded ' + published.length + ' existing Dev.to published article(s).');

for (const file of guides) {
  const slug = file.replace(/\.md$/i, '');
  const jsonPath = path.join(exportDir, slug + '.json');
  const url = new URL('/guides/' + slug + '/', site).href;
  let item;
  try {
    item = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const markdown = await fs.readFile(path.join(guidesDir, file), 'utf8');
    console.log('Missing social export for ' + slug + '; building a no-AI fallback pack from the guide.');
    item = await generateSocialPack({
      root: process.cwd(),
      slug,
      markdown,
      gemini: undefined,
      siteUrl: site
    });
  }
  if (item.canonicalUrl !== url) throw new Error('Canonical URL mismatch in social-export/' + slug + '.json');
  const state = log.articles[slug] || {};
  if (state.devto?.status === 'published' && !force) {
    console.log('Skipping ' + slug + ': already synced (use --force to refresh).');
    continue;
  }
  const matches = published.filter((article) => article.canonical_url === url);
  if (matches.length > 1) {
    state.devto = { status: 'skipped', reason: 'multiple_existing_canonical_matches', at: new Date().toISOString() };
    log.articles[slug] = state;
    console.warn('Skipping ' + slug + ': multiple Dev.to articles share the canonical URL.');
    continue;
  }
  const existing = matches[0];
  const payload = {
    article: {
      title: item.title,
      published: true,
      body_markdown: item.devtoMarkdown,
      canonical_url: url,
      main_image: item.coverImageUrl,
      tags: (item.tags || []).slice(0, 4),
      description: item.summary
    }
  };
  if (!existing) {
    const created = await request('https://dev.to/api/articles', {
      method: 'POST', body: JSON.stringify(payload)
    });
    if (!created.url || created.canonical_url !== url) throw new Error('Dev.to create response did not preserve the canonical article URL for ' + slug);
    state.devto = { status: 'published', id: created.id, url: created.url, at: new Date().toISOString(), synced: true, created: true };
    log.articles[slug] = state;
    published.push({ id: created.id, canonical_url: url });
    console.log('Published new Dev.to canonical article: ' + created.url);
    continue;
  }
  const updated = await request('https://dev.to/api/articles/' + existing.id, {
    method: 'PUT', body: JSON.stringify(payload)
  });
  if (!updated.url || updated.canonical_url !== url) throw new Error('Dev.to update response did not preserve the canonical article URL for ' + slug);
  state.devto = { status: 'published', id: updated.id || existing.id, url: updated.url, at: new Date().toISOString(), synced: true };
  log.articles[slug] = state;
  console.log('Updated Dev.to cover + inline posters: ' + updated.url);
}
await fs.mkdir(path.dirname(logPath), { recursive: true });
await fs.writeFile(logPath, JSON.stringify(log, null, 2) + '\n', 'utf8');
console.log('Dev.to poster synchronization pass completed.');
