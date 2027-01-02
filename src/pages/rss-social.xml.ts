export const prerender = true;
import fs from 'node:fs/promises';
import path from 'node:path';
import { getCollection } from 'astro:content';
import config from '../data/site-config.json';

const siteUrl = (process.env.SITE_URL || config.siteUrl || 'https://techfind360.pages.dev').replace(/\/+$/, '');
const xml = (value: unknown) => String(value ?? '').replace(/[<>&'"]/g, (char) => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
}[char]!));

async function imageFor(slug: string, coverImage?: string) {
  const socialPath = path.join(process.cwd(), 'social-export', slug + '.json');
  try {
    const pack = JSON.parse(await fs.readFile(socialPath, 'utf8'));
    if (typeof pack.coverImageUrl === 'string') {
      const parsed = new URL(pack.coverImageUrl);
      const local = path.join(process.cwd(), 'public', parsed.pathname.replace(/^\//, ''));
      const stat = await fs.stat(local);
      if (stat.isFile() && parsed.pathname.startsWith('/images/png/') && parsed.pathname.endsWith('.png')) {
        return { url: new URL(parsed.pathname, siteUrl).href, length: stat.size };
      }
    }
  } catch {}
  const candidate = coverImage?.replace(/^\//, '').replace(/^images\//, 'images/png/').replace(/\.svg$/i, '.png');
  if (candidate) {
    const relative = candidate.startsWith('public/') ? candidate.slice(7) : candidate;
    const local = path.join(process.cwd(), 'public', relative);
    try {
      const stat = await fs.stat(local);
      if (stat.isFile() && relative.startsWith('images/png/') && relative.endsWith('.png')) {
        return { url: new URL('/' + relative, siteUrl).href, length: stat.size };
      }
    } catch {}
  }
  return null;
}

export async function GET() {
  const guides = (await getCollection('guides', ({ data }) => !data.draft))
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
  const itemBlocks = await Promise.all(guides.map(async (guide) => {
    const image = await imageFor(guide.id, guide.data.coverImage);
    if (!image) return '';
    let description = guide.data.description;
    try {
      const pack = JSON.parse(await fs.readFile(path.join(process.cwd(), 'social-export', guide.id + '.json'), 'utf8'));
      const clean = String(pack.summary || pack.insight || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      if (clean) description = clean;
    } catch {}
    const url = siteUrl + '/guides/' + guide.id + '/';
    const date = guide.data.pubDate.toDate ? guide.data.pubDate.toDate() : new Date(guide.data.pubDate);
    return [
      '    <item>',
      '      <title>' + xml(guide.data.title) + '</title>',
      '      <link>' + xml(url) + '</link>',
      '      <guid isPermaLink="true">' + xml(url) + '</guid>',
      '      <pubDate>' + date.toUTCString() + '</pubDate>',
      '      <description>' + xml(description) + '</description>',
      '      <enclosure url="' + xml(image.url) + '" length="' + image.length + '" type="image/png" />',
      '      <media:content url="' + xml(image.url) + '" medium="image" type="image/png" />',
      '    </item>'
    ].join('\n');
  }));
  const items = itemBlocks.filter(Boolean).join('\n');
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>TechFind360 Social Image Feed</title>',
    '    <link>' + xml(siteUrl + '/') + '</link>',
    '    <description>New TechFind360 guides with verified PNG images and captions for social publishing workflows.</description>',
    '    <language>en</language>',
    '    <atom:link href="' + xml(siteUrl + '/rss-social.xml') + '" rel="self" type="application/rss+xml" />',
    '    <lastBuildDate>' + new Date().toUTCString() + '</lastBuildDate>',
    items,
    '  </channel>',
    '</rss>'
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
