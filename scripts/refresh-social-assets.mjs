import fs from 'node:fs/promises';
import path from 'node:path';
import config from '../src/data/site-config.json' with { type: 'json' };
import { ensurePngCopy } from './export-pngs.mjs';
import { toDevtoMarkdown } from './social-pack.mjs';
import sharp from 'sharp';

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
  const yamlValue = (key) => {
    const line = frontmatter?.[1]?.split(/\r?\n/).find((value) => value.startsWith(key + ':'));
    if (!line) return '';
    const raw = line.slice(key.length + 1).trim();
    if (raw.startsWith('"') && raw.endsWith('"')) { try { return JSON.parse(raw); } catch {} }
    return raw.replace(/^['"]|['"]$/g, '');
  };
  const posterUrls = {};
  for (const [key, filename, width, height] of [
    ['coverImage', 'cover-poster.png', 1200, 675],
    ['insightImage', 'insight-poster.png', 1200, 900],
    ['workflowImage', 'workflow-poster.png', 1200, 900],
    ['pinterestImage', 'pinterest-poster.png', 1000, 1500]
  ]) {
    const localPath = yamlValue(key);
    const expected = '/images/generated/' + slug + '/' + filename;
    if (localPath !== expected) throw new Error('Missing ' + key + ' poster reference in ' + slug);
    const filePath = path.join(process.cwd(), 'public', expected.slice(1));
    const [stat, metadata] = await Promise.all([fs.stat(filePath), sharp(filePath).metadata()]);
    if (stat.size <= 10 * 1024 || metadata.format !== 'png' || metadata.width !== width || metadata.height !== height) {
      throw new Error('Invalid ' + key + ' poster in ' + slug + ': ' + stat.size + ' bytes, ' + metadata.width + 'x' + metadata.height);
    }
    posterUrls[key] = new URL(expected, site).href;
  }
  const title = yamlValue('title') || item.title || slug.replace(/-/g, ' ');
  const description = yamlValue('description') || item.summary || '';
  item.canonicalUrl = canonicalUrl;
  item.title = title;
  item.coverImageUrl = posterUrls.coverImage;
  item.insightImageUrl = posterUrls.insightImage;
  item.workflowImageUrl = posterUrls.workflowImage;
  item.pinterestImageUrl = posterUrls.pinterestImage;
  item.pinterestTitle = item.pinterestTitle || title;
  item.pinterestDescription = item.pinterestDescription || ('Start with the real use case before picking a tool: ' + description + ' The pin turns the guide’s key takeaways and steps into a saveable visual.');
  item.photoCredit = yamlValue('photoCredit') || '';
  item.photoCreditUrl = yamlValue('photoCreditUrl') || '';
  item.photoLicenseUrl = yamlValue('photoLicenseUrl') || '';
  item.photoLicenseUrl = yamlValue('photoLicenseUrl') || '';
  item.summary = description;
  item.devtoMarkdown = await toDevtoMarkdown(markdown, site.origin);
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