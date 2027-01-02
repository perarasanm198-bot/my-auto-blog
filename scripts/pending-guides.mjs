import fs from 'node:fs/promises';
import path from 'node:path';

export async function selectNextPendingGuide({ root = process.cwd(), env = process.env } = {}) {
  const providers = [
    ['devto', Boolean(env.DEVTO_API_KEY)],
    ['hashnode', Boolean(env.HASHNODE_TOKEN && env.HASHNODE_PUB_ID)],
    ['bluesky', Boolean(env.BLUESKY_HANDLE && env.BLUESKY_APP_PASSWORD)],
  ].filter(([, enabled]) => enabled).map(([name]) => name);
  if (!providers.length) return '';

  const guidesDir = path.join(root, 'src/content/guides');
  const logPath = path.join(root, 'src/data/distribution-log.json');
  let log = { articles: {} };
  try { log = JSON.parse(await fs.readFile(logPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const articles = log.articles || {};

  const files = (await fs.readdir(guidesDir)).filter((file) => file.endsWith('.md')).sort();
  const candidates = [];
  for (const file of files) {
    const markdown = await fs.readFile(path.join(guidesDir, file), 'utf8');
    const frontmatter = markdown.match(/^---\s*\n([\s\S]*?)\n---/)?.[1] || '';
    if (!frontmatter || /^draft:\s*true\s*$/im.test(frontmatter)) continue;
    const slug = file.slice(0, -3);
    if (!/^[a-z0-9-]+$/.test(slug)) continue;
    const publishedAt = frontmatter.match(/^pubDate:\s*["']?([^"'\r\n]+)["']?\s*$/im)?.[1]?.trim() || '';
    candidates.push({ slug, publishedAt: Date.parse(publishedAt) || 0 });
  }
  candidates.sort((a, b) => a.publishedAt - b.publishedAt || a.slug.localeCompare(b.slug));

  for (const item of candidates) {
    const state = articles[item.slug] || {};
    if (providers.some((provider) => state[provider]?.status !== 'published')) return item.slug;
  }
  return '';
}