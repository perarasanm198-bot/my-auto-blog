import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import config from './src/data/site-config.json' with { type: 'json' };
import affiliateRegistry from './src/data/affiliates.json' with { type: 'json' };
function affiliateRel() {
  const approved = new Set((affiliateRegistry.programs || [])
    .filter((item) => item.enabled === true && typeof item.url === 'string' && /^https:\/\//i.test(item.url))
    .map((item) => item.url));
  return (tree) => {
    const visit = (node) => {
      if (!node || !Array.isArray(node.children)) return;
      for (const child of node.children) {
        if (child.type === 'element' && child.tagName === 'a' && approved.has(String(child.properties?.href || ''))) {
          const prior = Array.isArray(child.properties.rel) ? child.properties.rel : String(child.properties.rel || '').split(/\\s+/).filter(Boolean);
          child.properties.rel = [...new Set([...prior, 'sponsored', 'noopener', 'noreferrer'])];
        }
        visit(child);
      }
    };
    visit(tree);
  };
}
function wrapTables() {
  return (tree) => {
    const visit = (node) => {
      if (!node || !Array.isArray(node.children)) return;
      node.children = node.children.map((child) => {
        if (child.type === 'element' && child.tagName === 'table') {
          return { type: 'element', tagName: 'div', properties: { className: ['table-wrap'] }, children: [child] };
        }
        visit(child);
        return child;
      });
    };
    visit(tree);
  };
}
export default defineConfig({ markdown: { rehypePlugins: [wrapTables, affiliateRel] }, site: process.env.SITE_URL || config.siteUrl, integrations: [sitemap()], output: 'static' });