export const prerender = true;
import { getCollection } from 'astro:content';
import config from '../data/site-config.json';

const SITE_URL = (process.env.SITE_URL || config.siteUrl || 'https://techfind360.pages.dev').replace(/\/+$/, '');
const xml = (value: unknown) => String(value ?? '').replace(/[<>&'"]/g, (char) => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
}[char]!));

export async function GET() {
  const guides = (await getCollection('guides', ({ data }) => !data.draft))
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
  const items = guides.map((guide) => {
    const url = `${SITE_URL}/guides/${guide.id}/`;
    return `    <item>
      <title>${xml(guide.data.title)}</title>
      <link>${xml(url)}</link>
      <guid isPermaLink="true">${xml(url)}</guid>
      <description>${xml(guide.data.description)}</description>
      <pubDate>${guide.data.pubDate.toUTCString()}</pubDate>
      <category>${xml(guide.data.category)}</category>
    </item>`;
  }).join('\n');
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>TechFind360</title>
    <link>${SITE_URL}/</link>
    <description>Independent, practical guides to AI tools, workflows and software.</description>
    <language>en</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>`;
  return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
