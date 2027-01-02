import fs from 'node:fs/promises';
import path from 'node:path';
import { generateSocialPack } from './social-pack.mjs';

const slugArg = process.argv.indexOf('--slug');
const requested = slugArg >= 0 ? process.argv[slugArg + 1] : null;
const force = process.argv.includes('--force');
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const siteUrl = process.env.SITE_URL || 'https://techfind360.pages.dev';
const site = new URL(siteUrl);
console.log('Social pack site URL: ' + site.origin + ' (domain: ' + site.hostname + ')');

async function gemini(contents, generationConfig = {}) {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not configured');
  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + process.env.GEMINI_API_KEY,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contents, generationConfig }),
    },
  );
  if (!response.ok) {
    throw new Error('Gemini HTTP ' + response.status + ': ' + (await response.text()).slice(0, 300));
  }
  const data = await response.json();
  const content = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('\n').trim();
  if (!content) throw new Error('Gemini returned empty content');
  return content;
}

const files = (await fs.readdir('src/content/guides')).filter((file) => file.endsWith('.md'));
const slugs = requested ? [requested] : files.map((file) => file.slice(0, -3));

for (const slug of slugs) {
  console.log('Generating social pack for ' + slug + '...');
  if (!files.includes(slug + '.md')) throw new Error('Guide not found: ' + slug);
  if (!force) {
    try {
      await fs.access(path.join('social-export', slug + '.json'));
      console.log('Already exists: ' + slug);
      continue;
    } catch {
      // Missing export: generate it below.
    }
  }
  const markdown = await fs.readFile(path.join('src/content/guides', slug + '.md'), 'utf8');
  const title = markdown.match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1]?.replace(/^["']|["']$/g, '');
  await generateSocialPack({
    root: process.cwd(),
    slug,
    title,
    markdown,
    gemini: process.env.GEMINI_API_KEY ? gemini : undefined,
    siteUrl: site.origin,
  });
}
