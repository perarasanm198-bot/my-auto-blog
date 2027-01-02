import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const root = process.cwd();
const publicDir = path.join(root, 'public');
const imagesDir = path.join(publicDir, 'images');
const outputDir = path.join(imagesDir, 'png');
const MIN_BYTES = 8192;
const TARGET_WIDTH = 1200;

async function walk(dir, base = dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...await walk(absolute, base));
    else if (entry.isFile()) results.push(path.relative(base, absolute).split(path.sep).join('/'));
  }
  return results;
}

export async function ensurePngCopy(publicImagePath) {
  const clean = String(publicImagePath || '').split(/[?#]/)[0];
  if (!clean.startsWith('/images/') || !clean.toLowerCase().endsWith('.svg')) return publicImagePath;

  const relative = clean.slice('/images/'.length);
  const source = path.join(imagesDir, relative);
  const targetRelative = relative.replace(/\.svg$/i, '.png');
  const target = path.join(outputDir, targetRelative);
  await fs.mkdir(path.dirname(target), { recursive: true });

  const sourceSvg = await fs.readFile(source, 'utf8');
  // Explicit Linux-safe fallback order; original editorial SVGs remain untouched.
  const renderSvg = sourceSvg.replace(/font-family=(["'])[^"']*\1/gi,
    'font-family="Arial, Liberation Sans, DejaVu Sans, sans-serif"');

  await sharp(Buffer.from(renderSvg), { density: 192, limitInputPixels: false })
    .resize({ width: TARGET_WIDTH, fit: 'inside', withoutEnlargement: false })
    .png({ compressionLevel: 9, adaptiveFiltering: true, palette: false })
    .toFile(target);

  const [stat, metadata] = await Promise.all([fs.stat(target), sharp(target).metadata()]);
  if (metadata.format !== 'png' || metadata.width !== TARGET_WIDTH || !metadata.height) {
    throw new Error('Invalid PNG dimensions or format for ' + target + ': ' + JSON.stringify(metadata));
  }
  if (stat.size <= MIN_BYTES) throw new Error('PNG output is not large enough to syndicate: ' + target + ' (' + stat.size + ' bytes)');
  return '/images/png/' + targetRelative;
}

const svgPaths = (await walk(imagesDir))
  .filter((file) => file.toLowerCase().endsWith('.svg'))
  .sort();

if (!svgPaths.length) throw new Error('No SVG assets found under public/images.');

const manifest = [];
for (const relative of svgPaths) {
  const svgUrl = '/images/' + relative;
  const pngUrl = await ensurePngCopy(svgUrl);
  const pngPath = path.join(publicDir, pngUrl.replace(/^\/+/, ''));
  const [stat, metadata, bytes] = await Promise.all([
    fs.stat(pngPath),
    sharp(pngPath).metadata(),
    fs.readFile(pngPath),
  ]);
  manifest.push({
    source: svgUrl,
    output: pngUrl,
    width: metadata.width,
    height: metadata.height,
    bytes: stat.size,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  });
  console.log(svgUrl + ' -> ' + pngUrl + ' (' + metadata.width + 'x' + metadata.height + ', ' + stat.size + ' bytes)');
}

await fs.mkdir(outputDir, { recursive: true });
await fs.writeFile(path.join(outputDir, 'manifest.json'), JSON.stringify({ assets: manifest }, null, 2) + '\n');
console.log('Exported and verified ' + manifest.length + ' SVG assets as PNG. Minimum file size: ' + MIN_BYTES + ' bytes.');