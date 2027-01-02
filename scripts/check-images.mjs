import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const guidesDir = path.join(root, 'src/content/guides');
const publicDir = path.join(root, 'public');
const MIN_BYTES = 10 * 1024;
const posterSpecs = {
  coverImage: { file: 'cover-poster.png', width: 1200, height: 675 },
  insightImage: { file: 'insight-poster.png', width: 1200, height: 900 },
  workflowImage: { file: 'workflow-poster.png', width: 1200, height: 900 },
  pinterestImage: { file: 'pinterest-poster.png', width: 1000, height: 1500 }
};
function valueFromFrontmatter(raw, key) {
  const line = raw.split(/\r?\n/).find((item) => item.startsWith(key + ':'));
  if (!line) return '';
  const value = line.slice(key.length + 1).trim();
  if (value.startsWith('"') && value.endsWith('"')) { try { return JSON.parse(value); } catch {} }
  return value.replace(/^['"]|['"]$/g, '');
}
async function verifyPoster(slug, key, value) {
  const spec = posterSpecs[key];
  const expected = '/images/generated/' + slug + '/' + spec.file;
  if (value !== expected) throw new Error(slug + ' has an invalid ' + key + ' reference: ' + value + ' (expected ' + expected + ')');
  const absolute = path.join(publicDir, expected.slice(1));
  const [stat, metadata] = await Promise.all([fs.stat(absolute), sharp(absolute).metadata()]);
  if (stat.size <= MIN_BYTES) throw new Error('Poster is 10KB or smaller: ' + absolute + ' (' + stat.size + ' bytes)');
  if (metadata.format !== 'png' || metadata.width !== spec.width || metadata.height !== spec.height) {
    throw new Error('Poster has incorrect dimensions or format: ' + absolute + ' (' + JSON.stringify(metadata) + ')');
  }
  return stat.size;
}
const guideFiles = (await fs.readdir(guidesDir)).filter((file) => file.endsWith('.md')).sort();
if (!guideFiles.length) throw new Error('No guide Markdown files found.');
const missing = [];
let referencesChecked = 0;
let postersChecked = 0;
let posterBytes = 0;
for (const file of guideFiles) {
  const slug = file.replace(/\.md$/i, '');
  const source = await fs.readFile(path.join(guidesDir, file), 'utf8');
  const match = source.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!match) throw new Error('Missing frontmatter in ' + file);
  for (const key of Object.keys(posterSpecs)) {
    const value = valueFromFrontmatter(match[1], key);
    if (key === 'coverImage' && value === '/images/guides/' + slug + '.jpg') {
      const fallbackCover = '/images/generated/' + slug + '/cover-poster.png';
      posterBytes += await verifyPoster(slug, key, fallbackCover);
      const photoPath = path.join(publicDir, value.slice(1));
      const [stat, metadata] = await Promise.all([fs.stat(photoPath), sharp(photoPath).metadata()]);
      if (stat.size <= MIN_BYTES || metadata.format !== 'jpeg' || metadata.width < 1200 || metadata.height < 675) {
        throw new Error('Invalid local editorial photograph: ' + photoPath + ' (' + JSON.stringify(metadata) + ')');
      }
    } else {
      posterBytes += await verifyPoster(slug, key, value);
    }
    postersChecked++;
  }
  const refs = [];
  for (const key of ['coverImage', 'heroImage', 'proofImage', 'insightImage', 'workflowImage', 'pinterestImage']) {
    const value = valueFromFrontmatter(match[1], key);
    if (value) refs.push(value);
  }
  for (const item of source.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) refs.push(item[1].trim().split(/[?#]/)[0]);
  for (const item of source.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)) refs.push(item[1].trim().split(/[?#]/)[0]);
  for (const ref of new Set(refs)) {
    if (!ref.startsWith('/') || ref.startsWith('//') || /^https?:/i.test(ref)) continue;
    referencesChecked++;
    if (/\.svg$/i.test(ref) && /\/images\/(?:diagrams|editorial)\//i.test(ref)) {
      missing.push(file + ' still references a plain workflow SVG: ' + ref);
      continue;
    }
    const target = path.join(publicDir, ref.replace(/^\/+/, ''));
    try { await fs.access(target); } catch { missing.push(file + ' -> ' + ref); }
  }
  const sourcePhoto = path.join(root, 'assets/generated-photos', slug, 'source.jpg');
  const sourceMeta = path.join(root, 'assets/generated-photos', slug, 'source.json');
  let photoInfo = null;
  try { photoInfo = JSON.parse(await fs.readFile(sourceMeta, 'utf8')); }
  catch { missing.push(file + ' -> missing or invalid source metadata'); }
  // Original TechFind360 vector/editorial artwork intentionally has no photographic source.jpg.
  // Photo-backed assets must still retain a valid local JPEG source for provenance and rebuilds.
  if (photoInfo && !/^(?:Original TechFind360 editorial graphic|TechFind360)$/i.test(String(photoInfo.provider || '')) &&
      !/Original artwork/i.test(String(photoInfo.license || ''))) {
    try { const meta = await sharp(sourcePhoto).metadata(); if (meta.format !== 'jpeg' || !meta.width || !meta.height) throw new Error('invalid source photo'); }
    catch { missing.push(file + ' -> missing or invalid local source photograph'); }
  }
}
if (missing.length) throw new Error('Guide image validation failed:\n' + missing.join('\n'));
console.log('Verified ' + guideFiles.length + ' guides, ' + postersChecked + ' editorial PNG posters (>10KB; ' + Math.round(posterBytes / 1024) + 'KB total), and ' + referencesChecked + ' local image references.');
