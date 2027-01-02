export const prerender = true;
import { getCollection } from 'astro:content';
import config from '../data/site-config.json';
const siteUrl = (process.env.SITE_URL || config.siteUrl || 'https://techfind360.pages.dev').replace(/\/+$/, '');
export async function GET() {
  const guides = (await getCollection('guides', ({ data }) => !data.draft)).sort((a,b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
  const lines = ['# ' + config.brand, '', config.description, '', 'Canonical site: ' + siteUrl, '', '## Core pages', '- Home: ' + siteUrl + '/', '- Guides: ' + siteUrl + '/guides/', '- Interactive tools: ' + siteUrl + '/tools/', '- Search: ' + siteUrl + '/search/', '- RSS: ' + siteUrl + '/rss.xml', '', '## Full guide content'];
  for (const guide of guides) lines.push('', '### ' + guide.data.title, '- URL: ' + siteUrl + '/guides/' + guide.id + '/', '- Category: ' + guide.data.category, '- Updated: ' + (guide.data.updatedDate || guide.data.pubDate).toISOString(), '- Summary: ' + guide.data.description, '', String(guide.body || '').trim());
  return new Response(lines.join('\n') + '\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
