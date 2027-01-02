#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';

const root = process.cwd();
const args = process.argv.slice(2);
const value = (name, fallback = '') => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] || fallback : fallback; };
const urlInput = value('--url');
const slugInput = value('--slug');
if (!urlInput) {
  console.error('Usage: npm run fetch:source -- --url https://official.example/docs --slug source-topic');
  process.exit(2);
}
const safeSlug = (input) => String(input || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72);
function validatePublicHttps(input) {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Only public HTTPS URLs without embedded credentials are allowed.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Local and internal hostnames are blocked.');
  if (net.isIP(host) === 4) {
    const parts = host.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0 || (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168)) throw new Error('Private IPv4 addresses are blocked.');
  }
  if (net.isIP(host) === 6 && (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80'))) throw new Error('Private IPv6 addresses are blocked.');
  return url;
}
const url = validatePublicHttps(urlInput);
const response = await fetch(url, {
  redirect: 'follow', signal: AbortSignal.timeout(20000),
  headers: { 'User-Agent': 'TechFind360 Source Reader/1.0 (+https://techfind360.pages.dev/contact/)', Accept: 'text/html,application/xhtml+xml' }
});
if (!response.ok) throw new Error('Source fetch failed: HTTP ' + response.status + ' for ' + url.hostname);
validatePublicHttps(response.url || url.href);
const contentType = (response.headers.get('content-type') || '').toLowerCase();
if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) throw new Error('Expected HTML; received ' + contentType);
if (Number(response.headers.get('content-length') || 0) > 5 * 1024 * 1024) throw new Error('Source page exceeds the 5 MB safety limit.');
const html = await response.text();
if (Buffer.byteLength(html) > 5 * 1024 * 1024) throw new Error('Source page exceeds the 5 MB safety limit.');
const dom = new JSDOM(html, { url: response.url, contentType: 'text/html' });
const document = dom.window.document;
const article = new Readability(document.cloneNode(true), { charThreshold: 300 }).parse();
if (!article?.content || !article.textContent?.trim()) throw new Error('Readability could not identify a substantive article body.');
const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
turndown.remove(['script', 'style', 'noscript', 'nav', 'footer', 'form', 'button']);
const markdown = turndown.turndown(article.content).replace(/\n{3,}/g, '\n\n').trim();
if (markdown.length < 400) throw new Error('Extracted source is too short (' + markdown.length + ' characters).');
const finalUrl = response.url || url.href;
const hostname = new URL(finalUrl).hostname.replace(/^www\./, '');
const slug = safeSlug(slugInput || article.title || hostname);
if (!slug) throw new Error('Could not create a safe source-note slug.');
const fetchedAt = new Date().toISOString();
const hash = crypto.createHash('sha256').update(markdown).digest('hex');
const directory = path.join(root, 'assets/research');
await fs.mkdir(directory, { recursive: true });
const baseName = slug + '-' + safeSlug(hostname) + '-' + fetchedAt.slice(0, 10);
const note = {
  schemaVersion: 1, title: article.title || document.title || hostname, sourceUrl: finalUrl,
  publisher: article.siteName || hostname, fetchedAt, contentType,
  excerpt: String(article.excerpt || article.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 600),
  wordCount: markdown.split(/\s+/).filter(Boolean).length, sha256: hash, markdown
};
const markdownFile = path.join(directory, baseName + '.md');
const jsonFile = path.join(directory, baseName + '.json');
const markdownOutput = [
  '---', 'title: ' + JSON.stringify(note.title), 'sourceUrl: ' + JSON.stringify(note.sourceUrl),
  'publisher: ' + JSON.stringify(note.publisher), 'fetchedAt: ' + JSON.stringify(note.fetchedAt),
  'wordCount: ' + note.wordCount, 'sha256: ' + note.sha256, '---', '',
  '> Research extraction only. Verify volatile claims against the live source before publishing.', '', markdown, ''
].join('\n');
await Promise.all([
  fs.writeFile(markdownFile, markdownOutput, 'utf8'),
  fs.writeFile(jsonFile, JSON.stringify({ ...note, markdown: undefined, markdownFile: path.basename(markdownFile) }, null, 2) + '\n', 'utf8')
]);
dom.window.close();
console.log(JSON.stringify({ title: note.title, sourceUrl: note.sourceUrl, wordCount: note.wordCount, markdownFile, jsonFile, sha256: hash }, null, 2));
