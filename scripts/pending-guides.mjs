import fs from 'node:fs/promises';
import path from 'node:path';

export async function selectNextPendingGuide({ root = process.cwd(), env = process.env } = {}) {
  const providers = [
    ['devto', Boolean(env.DEVTO_API_KEY)],
    ['hashnode', Boolean(env.HASHNODE_TOKEN && env.HASHNODE_PUB_ID)],
    ['bluesky', Boolean(env.BLUESKY_HANDLE && env.BLUESKY_APP_PASSWORD)],
  ].filter(([, enabled]) => enabled).map(([name]) => name);
  if (!providers.length) return '';

  const queue = JSON.parse(await fs.readFile(path.join(root, 'src/data/topic-queue.json'), 'utf8'));
  let log = { articles: {} };
  try { log = JSON.parse(await fs.readFile(path.join(root, 'src/data/distribution-log.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const articles = log.articles || {};
  const candidates = queue.filter((item) => item.status === 'published' && /^[a-z0-9-]+$/.test(item.slug || ''))
    .sort((a, b) => String(a.publishedAt || a.seededAt || '').localeCompare(String(b.publishedAt || b.seededAt || '')));

  for (const item of candidates) {
    let markdown;
    try { markdown = await fs.readFile(path.join(root, 'src/content/guides', item.slug + '.md'), 'utf8'); }
    catch { continue; }
    const frontmatter = markdown.match(/^---\s*\n([\s\S]*?)\n---/)?.[1] || '';
    if (/^draft:\s*true\s*$/im.test(frontmatter)) continue;
    const state = articles[item.slug] || {};
    if (providers.some((provider) => state[provider]?.status !== 'published')) return item.slug;
  }
  return '';
}