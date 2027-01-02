export const prerender = true;
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { getCollection } from 'astro:content';
import config from '../data/site-config.json';

const siteUrl = (process.env.SITE_URL || config.siteUrl || 'https://techfind360.pages.dev').replace(/\/+$/, '');
const xml = (value: unknown) => String(value ?? '').replace(/[<>&'"]/g, (char) => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
}[char]!));

async function pinterestAsset(slug: string, frontmatterPath?: string) {
  const socialPath = path.join(process.cwd(), 'social-export', slug + '.json');
  let pack: Record<string, any> = {};
  try { pack = JSON.parse(await fs.readFile(socialPath, 'utf8')); } catch {}
  const imagePath = String(frontmatterPath || pack.pinterestImageUrl?.replace(/^https?:\/\/[^/]+/i, '') || '');
  if (!imagePath.startsWith('/images/generated/' + slug + '/pinterest-poster.png')) return null;
  const localPath = path.join(process.cwd(), 'public', imagePath.replace(/^\/+/, ''));
  try {
    const [stat, metadata] = await Promise.all([fs.stat(localPath), sharp(localPath).metadata()]);
    if (!stat.isFile() || stat.size <= 10 * 1024 || metadata.format !== 'png' || metadata.width !== 1000 || metadata.height !== 1500) return null;
    return {
      url: new URL(imagePath, siteUrl).href,
      length: stat.size,
      title: String(pack.pinterestTitle || pack.title || ''),
      caption: String(pack.pinterestDescription || pack.summary || ''),
      credit: String(pack.photoCredit || ''),
      creditUrl: String(pack.photoCreditUrl || ''),
      licenseUrl: String(pack.photoLicenseUrl || '')
    };
  } catch { return null; }
}

export async function GET() {
  const guides = (await getCollection('guides', ({ data }) => !data.draft))
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
  const itemBlocks = await Promise.all(guides.map(async (guide) => {
    const image = await pinterestAsset(guide.id, guide.data.pinterestImage);
    if (!image) return '';
    const url = siteUrl + '/guides/' + guide.id + '/';
    const date = guide.data.pubDate.toDate ? guide.data.pubDate.toDate() : new Date(guide.data.pubDate);
    const caption = image.caption || guide.data.description;
    return [
      '    <item>',
      '      <title>' + xml(image.title || guide.data.title) + '</title>',
      '      <link>' + xml(url) + '</link>',
      '      <guid isPermaLink="true">' + xml(url) + '</guid>',
      '      <pubDate>' + date.toUTCString() + '</pubDate>',
      '      <description>' + xml(caption) + '</description>',
      '      <enclosure url="' + xml(image.url) + '" length="' + image.length + '" type="image/png" />',
      '      <media:content url="' + xml(image.url) + '" medium="image" type="image/png" width="1000" height="1500" />',
      '      <media:title>' + xml(image.title || guide.data.title) + '</media:title>',
      '      <media:description>' + xml(caption) + '</media:description>',
      image.credit ? '      <media:credit role="photographer">' + xml(image.credit) + '</media:credit>' : '',
      image.licenseUrl ? '      <media:license>' + xml(image.licenseUrl) + '</media:license>' : '',
      '    </item>'
    ].filter(Boolean).join('\n');
  }));
  const items = itemBlocks.filter(Boolean).join('\n');
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>TechFind360 Pinterest-Ready Social Image Feed</title>',
    '    <link>' + xml(siteUrl + '/') + '</link>',
    '    <description>New TechFind360 guides with 1000×1500 Pinterest posters, reader hooks and canonical article links for Pinterest, Buffer and automation tools.</description>',
    '    <language>en</language>',
    '    <atom:link href="' + xml(siteUrl + '/rss-social.xml') + '" rel="self" type="application/rss+xml" />',
    '    <lastBuildDate>' + new Date().toUTCString() + '</lastBuildDate>',
    items,
    '  </channel>',
    '</rss>'
  ].join('\n');
  return new Response(body, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' }
  });
}
