import fs from 'node:fs/promises';
import path from 'node:path';
import config from '../src/data/site-config.json' with { type: 'json' };
import { ensurePngCopy } from './export-pngs.mjs';
import { toDevtoMarkdown } from './social-pack.mjs';

const site = new URL(process.env.SITE_URL || config.siteUrl || 'https://techfind360.pages.dev');
const exportDir = path.join(process.cwd(), 'social-export');
const guideDir = path.join(process.cwd(), 'src/content/guides');
const files = (await fs.readdir(exportDir)).filter((file) => file.endsWith('.json')).sort();

for (const file of files) {
  const jsonPath = path.join(exportDir, file);
  const item = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
  const slug = file.slice(0, -5);
  const guidePath = path.join(guideDir, slug + '.md');
  let markdown;
  try { markdown = await fs.readFile(guidePath, 'utf8'); } catch { continue; }
  const frontmatter = markdown.match(/^---\s*\n([\s\S]*?)\n---/);
  const cover = frontmatter?.[1]?.match(/^(?:coverImage|heroImage):\s*["']?([^"'\r\n]+)["']?/m)?.[1]?.trim();
  const canonicalUrl = new URL('/guides/' + slug + '/', site).href;
  item.canonicalUrl = canonicalUrl;
  if (cover) item.coverImageUrl = new URL(await ensurePngCopy(cover), site).href;
  item.devtoMarkdown = await toDevtoMarkdown(item.devtoMarkdown || markdown, site.origin);
  if (typeof item.blueskyPost === 'string') {
    item.blueskyPost = item.blueskyPost.replace(/https:\/\/techfind360\.pages\.dev/g, site.origin);
    item.blueskyPost = item.blueskyPost.replace(/https?:\/\/[^/\s]+\/guides\/[a-z0-9-]+\/?/g, canonicalUrl);
  }
  await fs.writeFile(jsonPath, JSON.stringify(item, null, 2) + '\n');

  const markdownPath = path.join(exportDir, slug + '.md');
  try {
    let socialMarkdown = await fs.readFile(markdownPath, 'utf8');
    socialMarkdown = socialMarkdown.replace(/https:\/\/techfind360\.pages\.dev/g, site.origin);
    socialMarkdown = socialMarkdown.replace(/^(\*\*Canonical URL:\*\*\s+).*$/m, '$1' + canonicalUrl);
    await fs.writeFile(markdownPath, socialMarkdown);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  console.log('Refreshed social assets: ' + slug);
}