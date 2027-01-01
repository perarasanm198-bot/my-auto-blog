import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import config from './src/data/site-config.json' with { type: 'json' };
export default defineConfig({ site: process.env.SITE_URL || config.siteUrl, integrations: [sitemap()], output: 'static' });