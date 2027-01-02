export const prerender = true;
import { getCollection } from 'astro:content';
import config from '../data/site-config.json';

const siteUrl = (process.env.SITE_URL || config.siteUrl || 'https://techfind360.pages.dev').replace(/\/+$/, '');

export async function GET() {
  const guides = (await getCollection('guides', ({ data }) => !data.draft))
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
  const categories = [...new Set(guides.map((guide) => guide.data.category))].sort();
  const lines = [
    '# TechFind360',
    '',
    '> Independent, practical guides to AI tools, workflows and software for freelancers and small businesses.',
    '',
    '## Mission',
    '',
    'TechFind360 explains what AI and automation tools do, where they help, their trade-offs, their operating costs and the work required to maintain them. We prioritise clear sourcing, honest limitations and useful implementation guidance.',
    '',
    '## Content categories',
    '',
    ...categories.map((category) => '- ' + category),
    '',
    '## Feeds and discovery',
    '',
    '- RSS: ' + siteUrl + '/rss.xml',
    '- Rich-image social RSS (Pinterest, Buffer, Make/IFTTT): ' + siteUrl + '/rss-social.xml',
    '- Sitemap: ' + siteUrl + '/sitemap-index.xml',
    '- Guides index: ' + siteUrl + '/guides/',
    '',
    '## Published guides',
    '',
    ...guides.map((guide) => '- [' + guide.data.title + '](' + siteUrl + '/guides/' + guide.id + '/): ' + guide.data.description),
    '',
    '## Editorial and commercial policies',
    '',
    '- About: ' + siteUrl + '/about/',
    '- Editorial policy: ' + siteUrl + '/editorial-policy/',
    '- Affiliate disclosure: ' + siteUrl + '/disclosure/',
    '- Privacy: ' + siteUrl + '/privacy/',
    '- Contact: ' + siteUrl + '/contact/',
    ''
  ];
  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' }
  });
}