import fs from 'node:fs/promises';
import config from '../src/data/site-config.json' with { type: 'json' };

const site = (process.env.SITE_URL || config.siteUrl || 'https://techfind360.pages.dev').replace(/\/+$/, '');
if (!/^https?:\/\//i.test(site)) throw new Error('SITE_URL must be an absolute HTTP(S) URL.');
const contents = 'User-agent: *\nAllow: /\n\nSitemap: ' + site + '/sitemap-index.xml\n';
await fs.writeFile('public/robots.txt', contents);
console.log('Wrote robots.txt for ' + site);