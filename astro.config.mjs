import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import config from './src/data/site-config.json' with { type: 'json' };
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
export default defineConfig({ markdown: { rehypePlugins: [wrapTables] }, site: process.env.SITE_URL || config.siteUrl, integrations: [sitemap()], output: 'static' });