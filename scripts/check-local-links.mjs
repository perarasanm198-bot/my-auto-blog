#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const origin = new URL(process.env.SITE_URL || 'https://techfind360.pages.dev').origin;
const problems = [];
const exists = async (target) => { try { return (await fs.stat(target)).isFile(); } catch { return false; } };
async function walk(directory) {
  const found = [];
  let entries = [];
  try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch { return found; }
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await walk(full)); else found.push(full);
  }
  return found;
}
async function resolveLocal(raw, sourceFile = null) {
  const cleaned = raw.trim().replace(/&amp;/g, '&');
  if (!cleaned || /^(?:#|mailto:|tel:|data:|javascript:)/i.test(cleaned)) return;
  let pathname;
  try {
    if (/^https?:\/\//i.test(cleaned)) {
      const parsed = new URL(cleaned);
      if (parsed.origin !== origin) return;
      pathname = parsed.pathname;
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(cleaned) || cleaned.startsWith('//')) return;
    else {
      const base = sourceFile ? '/' + path.relative(dist, sourceFile).split(path.sep).join('/') : '/';
      pathname = new URL(cleaned, 'https://local.invalid' + base).pathname;
    }
  } catch { problems.push({ source: sourceFile || 'Markdown', target: raw, reason: 'invalid URL' }); return; }
  try { pathname = decodeURIComponent(pathname); } catch {}
  if (!pathname.startsWith('/')) pathname = '/' + pathname;
  const safe = path.resolve(dist, '.' + pathname);
  if (safe !== dist && !safe.startsWith(dist + path.sep)) { problems.push({ source: sourceFile || 'Markdown', target: raw, reason: 'path escapes dist' }); return; }
  const candidates = [safe];
  if (pathname.endsWith('/') || !path.extname(pathname)) candidates.unshift(path.join(safe, 'index.html'));
  for (const candidate of candidates) if (await exists(candidate)) return;
  problems.push({ source: sourceFile || 'Markdown', target: raw, reason: 'missing local target' });
}
const guideFiles = (await walk(path.join(root, 'src/content/guides'))).filter(file => file.endsWith('.md'));
for (const file of guideFiles) {
  const source = await fs.readFile(file, 'utf8');
  const refs = [
    ...[...source.matchAll(/!?(?:\[[^\]]*\])\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)].map(match => match[1]),
    ...[...source.matchAll(/(?:href|src|poster)=["']([^"']+)["']/gi)].map(match => match[1])
  ];
  for (const ref of refs) await resolveLocal(ref);
}
const htmlFiles = (await walk(dist)).filter(file => file.endsWith('.html'));
for (const file of htmlFiles) {
  const html = await fs.readFile(file, 'utf8');
  const refs = [
    ...[...html.matchAll(/\b(?:href|src|poster)=["']([^"']+)["']/gi)].map(match => match[1]),
    ...[...html.matchAll(/\bsrcset=["']([^"']+)["']/gi)].flatMap(match => match[1].split(',').map(item => item.trim().split(/\s+/)[0]))
  ];
  for (const ref of refs) await resolveLocal(ref, file);
}
if (problems.length) {
  console.error('Broken local guide links or image assets:');
  for (const issue of problems) console.error('- ' + issue.source + ' -> ' + issue.target + ' (' + issue.reason + ')');
  process.exit(1);
}
console.log('Local-link check passed: ' + guideFiles.length + ' guide Markdown files and ' + htmlFiles.length + ' built HTML pages scanned.');
