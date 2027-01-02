import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const guidesDir = path.join(root, 'src/content/guides');
const publicDir = path.join(root, 'public');
const files = (await fs.readdir(guidesDir)).filter(file => file.endsWith('.md'));
const missing = [];
let checked = 0;

for (const file of files) {
  const source = await fs.readFile(path.join(guidesDir, file), 'utf8');
  const frontmatter = source.match(/^---\s*\n([\s\S]*?)\n---/);
  const refs = [];
  if (frontmatter) {
    for (const key of ['coverImage', 'heroImage', 'proofImage']) {
      const line = frontmatter[1].split(/\\r?\\n/).find(item => item.startsWith(key + ':'));
      if (line) refs.push(line.slice(key.length + 1).trim().replace(/^['\"]|['\"]$/g, ''));
    }
  }
  for (const match of source.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) refs.push(match[1].trim().split(/[?#]/)[0]);
  for (const match of source.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)) refs.push(match[1].trim().split(/[?#]/)[0]);
  for (const ref of new Set(refs)) {
    if (!ref.startsWith('/') || ref.startsWith('//') || /^https?:/i.test(ref)) continue;
    checked++;
    const target = path.join(publicDir, ref.replace(/^\/+/, ''));
    try { await fs.access(target); }
    catch { missing.push(file + ' -> ' + ref); }
  }
}

if (missing.length) {
  console.error('Missing local guide image files:\n' + missing.join('\n'));
  process.exit(1);
}
console.log('Verified ' + checked + ' local image references across ' + files.length + ' guides; zero broken paths.');
