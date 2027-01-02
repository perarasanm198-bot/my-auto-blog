import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const guidesDir = path.join(root, 'src/content/guides');
const publicDir = path.join(root, 'public');
const pngDir = path.join(publicDir, 'images/png');
const guideFiles = (await fs.readdir(guidesDir)).filter((file) => file.endsWith('.md')).sort();
const missing = [];
let checked = 0;

for (const file of guideFiles) {
  const source = await fs.readFile(path.join(guidesDir, file), 'utf8');
  const frontmatter = source.match(/^---\s*\n([\s\S]*?)\n---/);
  const refs = [];
  if (frontmatter) {
    for (const key of ['coverImage', 'heroImage', 'proofImage']) {
      const line = frontmatter[1].split(/\r?\n/).find((item) => item.startsWith(key + ':'));
      if (line) refs.push(line.slice(key.length + 1).trim().replace(/^['"]|['"]$/g, ''));
    }
  }
  for (const match of source.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) refs.push(match[1].trim().split(/[?#]/)[0]);
  for (const match of source.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)) refs.push(match[1].trim().split(/[?#]/)[0]);
  for (const ref of new Set(refs)) {
    if (!ref.startsWith('/') || ref.startsWith('//') || /^https?:/i.test(ref)) continue;
    checked++;
    const target = path.join(publicDir, ref.replace(/^\/+/, ''));
    try { await fs.access(target); } catch { missing.push(file + ' -> ' + ref); }
  }
}
if (missing.length) throw new Error('Missing local guide image files:\n' + missing.join('\n'));

const pngFiles = (await fs.readdir(pngDir, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.png'));
if (!pngFiles.length) throw new Error('No PNG syndication assets found.');
for (const entry of pngFiles) {
  const relative = entry.parentPath ? path.relative(pngDir, entry.parentPath) : '';
  const filePath = path.join(pngDir, relative, entry.name);
  const [stat, metadata] = await Promise.all([fs.stat(filePath), sharp(filePath).metadata()]);
  if (stat.size <= 5 * 1024) throw new Error('PNG is 5KB or smaller: ' + filePath);
  if (metadata.format !== 'png' || metadata.width !== 1200 || !metadata.height) {
    throw new Error('Invalid PNG output: ' + filePath + ' (' + JSON.stringify(metadata) + ')');
  }
}
console.log('Verified ' + checked + ' guide image references across ' + guideFiles.length + ' guides and ' + pngFiles.length + ' PNG files.');