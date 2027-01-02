import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const src = path.join(root, 'src');
const required = [
  'llms.txt', 'rss.xml', 'rss-social.xml', 'sitemap-index.xml', 'robots.txt',
  'about/index.html', 'contact/index.html', 'privacy/index.html',
  'editorial-policy/index.html', 'disclosure/index.html', 'guides/index.html', 'tools/index.html',
];
for (const relative of required) {
  try { await fs.access(path.join(dist, relative)); }
  catch { throw new Error('Required build output is missing: dist/' + relative); }
}

const socialRss = await fs.readFile(path.join(dist, 'rss-social.xml'), 'utf8');
if (!socialRss.includes('xmlns:media="http://search.yahoo.com/mrss/"')
  || !socialRss.includes('xmlns:atom="http://www.w3.org/2005/Atom"')
  || !socialRss.includes('<item>') || !socialRss.includes('<enclosure ')
  || !socialRss.includes('<media:content ')
  || !socialRss.includes('width=\"1000\" height=\"1500\"')
  || !socialRss.includes('<media:description>')) {
  throw new Error('Rich-image RSS is missing required namespaces or verified image items.');
}

const guideDir = path.join(src, 'content/guides');
const guideFiles = (await fs.readdir(guideDir)).filter((file) => file.endsWith('.md'));
const published = [];
for (const file of guideFiles) {
  const source = await fs.readFile(path.join(guideDir, file), 'utf8');
  const fm = source.match(/^---\s*\n([\s\S]*?)\n---/)?.[1] || '';
  if (!/^draft:\s*true\s*$/im.test(fm)) published.push(file.slice(0, -3));
}
for (const slug of published) {
  const source = await fs.readFile(path.join(guideDir, slug + '.md'), 'utf8');
  const body = source.replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, '');
  const links = [...body.matchAll(/\[([^\]]+)\]\((\/guides\/([a-z0-9-]+)\/?)(?:#[^)]+)?\)/g)];
  for (const match of links) {
    if (match[1].trim() === match[2] || match[1].trim() === match[3] || match[1].trim().startsWith('/guides/')) {
      throw new Error('Internal guide anchor is not human-readable in ' + slug + ': ' + match[0]);
    }
  }
  const prose = body.replace(/\[[^\]]+\]\(\/guides\/[a-z0-9-]+\/?(?:#[^)]+)?\)/g, '');
  if (/(?:^|\s)\/guides\/[a-z0-9-]+\/?(?=$|[\s,.;!?])/m.test(prose)) {
    throw new Error('Raw /guides/ URL remains in body prose for ' + slug);
  }
  const uniqueInternalSlugs = new Set(links.map((match) => match[3]));
  if (uniqueInternalSlugs.size < 2) {
    throw new Error('Published guide needs at least two contextual sibling-guide links: ' + slug);
  }
  const output = path.join(dist, 'guides', slug, 'index.html');
  try { await fs.access(output); } catch { throw new Error('Published guide output missing: ' + output); }
  const html = await fs.readFile(output, 'utf8');
  const h1Count = (html.match(/<h1\b/gi) || []).length;
  if (h1Count !== 1) throw new Error('Published guide must have exactly one H1: ' + slug);
  const schemaBlocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const schemaTypes = [];
  for (const block of schemaBlocks) {
    let parsed;
    try { parsed = JSON.parse(block[1]); } catch { throw new Error('Invalid JSON-LD in published guide: ' + slug); }
    const graph = Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
    for (const entity of graph) if (entity && entity['@type']) schemaTypes.push(entity['@type']);
  }
  if (!schemaTypes.includes('Article') || !schemaTypes.includes('BreadcrumbList')) {
    throw new Error('Published guide is missing Article or BreadcrumbList JSON-LD: ' + slug);
  }
  if (/^##\s+Frequently Asked Questions?\s*$/im.test(body) && !schemaTypes.includes('FAQPage')) {
    throw new Error('Guide with a correctly structured FAQ section must emit FAQPage JSON-LD: ' + slug);
  }
}

async function walk(dir) {
  const results = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...await walk(full));
    else if (entry.isFile()) results.push(full);
  }
  return results;
}
const htmlFiles = (await walk(dist)).filter((file) => file.endsWith('.html'));
const forbidden = [['perarasanm198', 'gmail.com'].join('@'), ['example', 'com'].join('.')];
for (const file of htmlFiles) {
  const html = await fs.readFile(file, 'utf8');
  for (const token of forbidden) if (html.toLowerCase().includes(token)) throw new Error('Forbidden placeholder or private email found in ' + file);
  if (!html.includes('twitter:card') || !html.includes('og:image')) throw new Error('Missing social metadata in ' + file);
  const links = [...html.matchAll(/\bhref=["'](\/[^"'#?]*)(?:[?#][^"']*)?["']/gi)].map((match) => match[1]);
  for (const href of links) {
    const clean = decodeURIComponent(href).replace(/^\/+/, '');
    const candidate = clean ? path.join(dist, clean) : path.join(dist, 'index.html');
    let resolved = candidate;
    try { const stat = await fs.stat(candidate); if (stat.isDirectory()) resolved = path.join(candidate, 'index.html'); }
    catch {
      if (!path.extname(candidate)) resolved = path.join(candidate, 'index.html');
    }
    try { await fs.access(resolved); }
    catch { throw new Error('Broken internal link ' + href + ' in ' + file); }
  }
}
const robots = await fs.readFile(path.join(dist, 'robots.txt'), 'utf8');
if (!robots.includes('/sitemap-index.xml') || !/User-agent:\s*\*/.test(robots) || !/Allow:\s*\//.test(robots)) {
  throw new Error('robots.txt is missing an allow-all rule or sitemap reference.');
}
const repositoryFiles = await walk(root);
for (const file of repositoryFiles) {
  const relative = path.relative(root, file).split(path.sep);
  if (relative[0] === 'node_modules' || relative[0] === '.git' || relative[0] === 'dist') continue;
  if (!/\.(?:astro|css|html|js|json|md|mjs|svg|ts|txt|yml|yaml)$/i.test(file)) continue;
  const value = await fs.readFile(file, 'utf8');
  for (const token of forbidden) {
    if (value.toLowerCase().includes(token)) throw new Error('Forbidden token found in repository file ' + file);
  }
}
const guideHtml = await fs.readFile(path.join(dist, 'guides', published[0], 'index.html'), 'utf8');
if (!guideHtml.includes('Article') || !guideHtml.includes('BreadcrumbList')) throw new Error('Guide structured data is incomplete.');
console.log('Verified ' + htmlFiles.length + ' HTML pages, ' + published.length + ' published guides, required routes, internal links, metadata and privacy strings.');