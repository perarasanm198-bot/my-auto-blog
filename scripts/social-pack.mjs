import fs from 'node:fs/promises';
import path from 'node:path';
import { ensurePngCopy } from './export-pngs.mjs';
import sharp from 'sharp';

const banned = [
  'game-changer',
  'revolutionize',
  "in today's fast-paced world",
  'delve',
  'unlock',
  'seamless',
  'elevate',
];

function frontmatter(md) {
  const m = md.match(/^---\s*\n([\s\S]*?)\n---/);
  const get = (key) => (m?.[1]?.match(new RegExp('^' + key + ':\\s*(.+)$', 'm'))?.[1] || '')
    .trim().replace(/^['"]|['"]$/g, '');
  return { title: get('title'), description: get('description'), category: get('category'), coverImage: get('coverImage'), insightImage: get('insightImage') || get('proofImage'), workflowImage: get('workflowImage'), pinterestImage: get('pinterestImage'), photoCredit: get('photoCredit'), photoCreditUrl: get('photoCreditUrl'), photoLicenseUrl: get('photoLicenseUrl') };
}

function jsonOnly(value) {
  const source = String(value || '').replace(/^\uFEFF/, '').replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '').trim();
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Gemini response did not contain a JSON object');
  return JSON.parse(source.slice(start, end + 1));
}

function cleanText(value) {
  let text = String(value || '');
  for (const phrase of banned) {
    text = text.replace(new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '');
  }
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/([,;])\s*([,;])/g, '$2')
    .replace(/\s{3,}/g, '\n\n')
    .trim();
}

/** Keep the canonical URL in the post and trim only the body at a word boundary. */
export function fitPostWithUrl(text, url, maxLen) {
  const canonical = String(url || '').trim();
  const body = cleanText(String(text || '').replaceAll(canonical, '').trim());
  if (!canonical) throw new Error('canonicalUrl is required to fit a social post');
  if (canonical.length > maxLen) throw new Error(`Canonical URL is longer than the ${maxLen}-character post limit`);
  const available = maxLen - canonical.length - (body ? 1 : 0);
  if (body.length <= available) return body ? body + ' ' + canonical : canonical;
  if (available <= 0) return canonical;
  let clipped = body.slice(0, available).trimEnd();
  const boundary = clipped.lastIndexOf(' ');
  if (boundary > Math.floor(available * 0.45)) clipped = clipped.slice(0, boundary);
  clipped = clipped.replace(/[ ,;:—-]+$/g, '').trim();
  return clipped ? clipped + ' ' + canonical : canonical;
}

export async function toDevtoMarkdown(md, site) {
  const siteOrigin = new URL(site).origin;
  const normalizeUrl = (raw) => {
    const value = String(raw || '').trim();
    const absolute = new URL(value, siteOrigin);
    if (absolute.hostname === 'techfind360.pages.dev' && siteOrigin !== 'https://techfind360.pages.dev') {
      absolute.host = new URL(siteOrigin).host;
    }
    return absolute;
  };
  const pngUrl = async (raw) => {
    const absolute = normalizeUrl(raw);
    if (absolute.origin === siteOrigin && absolute.pathname.startsWith('/images/') && absolute.pathname.toLowerCase().endsWith('.svg')) {
      absolute.pathname = await ensurePngCopy(absolute.pathname);
    }
    return absolute.href;
  };

  let body = String(md || '').replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, '');
  const figures = [...body.matchAll(/<figure\b[^>]*>([\s\S]*?)<\/figure>/gi)];
  for (const match of figures.reverse()) {
    const img = match[1].match(/<img\b([^>]*)>/i);
    const src = img?.[1].match(/\bsrc=["']([^"']+)["']/i)?.[1];
    const alt = img?.[1].match(/\balt=["']([^"']*)["']/i)?.[1] || '';
    const caption = match[1].match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i)?.[1]
      ?.replace(/<[^>]+>/g, '').trim() || '';
    const image = src ? '![' + alt + '](' + await pngUrl(src) + ')' : '';
    const converted = [image, caption ? '_' + caption + '_' : ''].filter(Boolean).join('\n\n');
    body = body.slice(0, match.index) + converted + body.slice(match.index + match[0].length);
  }

  const htmlImages = [...body.matchAll(/<img\b([^>]*)>/gi)];
  for (const match of htmlImages.reverse()) {
    const src = match[1].match(/\bsrc=["']([^"']+)["']/i)?.[1];
    const alt = match[1].match(/\balt=["']([^"']*)["']/i)?.[1] || '';
    const converted = src ? '![' + alt + '](' + await pngUrl(src) + ')' : '';
    body = body.slice(0, match.index) + converted + body.slice(match.index + match[0].length);
  }

  const markdownImages = [...body.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)];
  for (const match of markdownImages.reverse()) {
    const raw = match[2].trim().split(/\s+["']/)[0];
    body = body.slice(0, match.index) + '![' + match[1] + '](' + await pngUrl(raw) + ')' + body.slice(match.index + match[0].length);
  }

  body = body.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
    const cleanLabel = label.replace(/<[^>]+>/g, '').trim();
    return cleanLabel ? '[' + cleanLabel + '](' + normalizeUrl(href).href + ')' : normalizeUrl(href).href;
  });
  body = body.replace(/\]\((\/(?:guides|tools|images)\/[^)\s]+)(\s+"[^"]*")?\)/g,
    (_, href, title = '') => '](' + normalizeUrl(href).href + title + ')');
  body = body.replace(/https:\/\/techfind360\.pages\.dev/g, siteOrigin);
  return body.replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim();
}
function extractHeadings(markdown) {
  return [...markdown.matchAll(/^##\s+(.+)$/gm)].slice(0, 2).map((match) => match[1].trim());
}

function buildFallbackPack({ title, summary, headings, canonicalUrl }) {
  const context = headings.length ? headings.join(' and ') : 'the main workflow and practical trade-offs';
  const xPost = `A practical look at ${title}: ${summary}`;
  const linkedinPost = [
    `I put together a practical guide to ${title.toLowerCase()}.`,
    summary,
    headings.length ? `It covers ${context.toLowerCase()}.` : 'It focuses on the steps, decisions and trade-offs that matter when putting the workflow into practice.',
    'The aim is to make the options easier to compare without promising a perfect setup. Start with the simplest approach that fits the job, test it on a small example, and keep an eye on maintenance and cost as the workflow grows.',
    'What would you check first before adopting this approach?',
    `Read the guide: ${canonicalUrl}`,
  ].join('\n\n');
  const redditComment = `For anyone comparing options, I would start by writing down the exact task and the integrations it needs. Then test one small end-to-end workflow before committing. The guide covers ${context.toLowerCase()} and notes practical trade-offs rather than assuming one tool fits every use case.\n\n[OPTIONAL: add comparison link only if directly relevant]`;
  const blueskyPost = `A practical guide to ${title}. ${summary}`;
  return {
    xPost,
    linkedinPost,
    redditComment,
    blueskyPost,
    pinterestTitle: title,
    pinterestDescription: `This guide covers ${context.toLowerCase()} with practical considerations. The four-step workflow poster gives a quick visual overview of the process.`,
  };
}

function normalizePack(data, { title, summary, headings, canonicalUrl }) {
  const fallback = buildFallbackPack({ title, summary, headings, canonicalUrl });
  const result = {};
  for (const key of ['xPost', 'linkedinPost', 'redditComment', 'blueskyPost', 'pinterestTitle', 'pinterestDescription']) {
    result[key] = cleanText(data?.[key] || fallback[key]) || fallback[key];
  }
  result.xPost = fitPostWithUrl(result.xPost, canonicalUrl, 260);
  result.blueskyPost = fitPostWithUrl(result.blueskyPost, canonicalUrl, 280);
  const words = result.linkedinPost.match(/\b[\w’'-]+\b/g) || [];
  if (words.length < 70 || words.length > 250) {
    console.warn(`LinkedIn post for ${title} is ${words.length} words; expected a usable range of 70–250. Continuing.`);
  }
  return result;
}

export async function generateSocialPack({ root = process.cwd(), slug, title, markdown, gemini, siteUrl }) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Invalid slug');
  const normalizedSiteUrl = new URL(siteUrl || 'https://techfind360.pages.dev').origin;
  const canonicalUrl = new URL('/guides/' + slug + '/', normalizedSiteUrl).href;
  const fm = frontmatter(markdown);
  const articleTitle = title || fm.title || slug.replace(/-/g, ' ');
  const devtoMarkdown = await toDevtoMarkdown(markdown, normalizedSiteUrl);
  const summary = fm.description || devtoMarkdown.replace(/[#*_\`]/g, '').replace(/\s+/g, ' ').slice(0, 220);
  const headings = extractHeadings(markdown);
  const verifyPoster = async (imagePath, name, width, height) => {
    if (!imagePath || !imagePath.startsWith('/images/generated/' + slug + '/')) {
      throw new Error('Missing ' + name + ' poster path for ' + slug);
    }
    const localPath = path.join(root, 'public', imagePath.replace(/^\/+/, ''));
    const [stat, metadata] = await Promise.all([fs.stat(localPath), sharp(localPath).metadata()]);
    if (stat.size <= 10 * 1024 || metadata.format !== 'png' || metadata.width !== width || metadata.height !== height) {
      throw new Error('Invalid ' + name + ' poster for ' + slug + ': ' + stat.size + ' bytes, ' + metadata.width + 'x' + metadata.height);
    }
    return new URL(imagePath, normalizedSiteUrl).href;
  };
  const [coverImageUrl, insightImageUrl, workflowImageUrl, pinterestImageUrl] = await Promise.all([
    verifyPoster(fm.coverImage, 'cover', 1200, 675),
    verifyPoster(fm.insightImage, 'insight', 1200, 900),
    verifyPoster(fm.workflowImage, 'workflow', 1200, 900),
    verifyPoster(fm.pinterestImage, 'Pinterest', 1000, 1500)
  ]);
  const prompt = [
    'Write a natural social pack for a solo automation builder sharing practical notes.',
    'Use short plain-English sentences, honest trade-offs, no fake personal experience, benchmark numbers or unsupported claims.',
    'Avoid these phrases entirely: ' + banned.join(', '),
    'No emoji spam and at most two hashtags. Do not invent details.',
    'Canonical URL: ' + canonicalUrl,
    'Title: ' + articleTitle,
    'Summary: ' + summary,
    'Article headings: ' + headings.join(' | '),
    'Article: ' + devtoMarkdown.slice(0, 12000),
    'Return JSON only with string fields xPost, linkedinPost, redditComment, blueskyPost, pinterestTitle, pinterestDescription.',
    'X and Bluesky should be concise; LinkedIn should be roughly 120–180 words. Pinterest description must be exactly two useful sentences, include a specific reader hook and mention the four-step workflow poster.',
  ].join('\n\n');

  let generated;
  let lastError;
  if (typeof gemini === 'function') {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const raw = await gemini([{ role: 'user', parts: [{ text: prompt }] }], {
          temperature: 0.55,
          responseMimeType: 'application/json',
          maxOutputTokens: 1800,
        });
        const parsed = jsonOnly(raw);
        const required = ['xPost', 'linkedinPost', 'redditComment', 'blueskyPost', 'pinterestTitle', 'pinterestDescription'];
        const missing = required.filter((key) => typeof parsed?.[key] !== 'string' || !parsed[key].trim());
        if (missing.length) throw new Error('Gemini JSON missing or empty fields: ' + missing.join(', '));
        generated = parsed;
        break;
      } catch (error) {
        lastError = error;
        console.warn(`Social pack Gemini attempt ${attempt}/2 failed for ${slug}: ${error.message}`);
      }
    }
  } else {
    lastError = new Error('Gemini generator was not provided');
  }

  if (!generated) {
    console.warn(`Using safe social pack fallback for ${slug}. Exact Gemini error: ${lastError?.stack || lastError?.message || lastError}`);
    generated = buildFallbackPack({ title: articleTitle, summary, headings, canonicalUrl });
  }

  const pack = normalizePack(generated, { title: articleTitle, summary, headings, canonicalUrl });
  const md = [
    '# Social distribution pack',
    '',
    '**Guide:** ' + articleTitle,
    '**Canonical URL:** ' + canonicalUrl,
    '',
    '## X / Twitter Post',
    '',
    pack.xPost,
    '',
    '## LinkedIn Post',
    '',
    pack.linkedinPost,
    '',
    '## Reddit Helpful Comment Template',
    '',
    pack.redditComment,
    '',
    '## Bluesky Post',
    '',
    pack.blueskyPost,
    '',
    '## Pinterest Pin Title + Description',
    '',
    '**Title:** ' + pack.pinterestTitle,
    '',
    '**Description:** ' + pack.pinterestDescription,
    '',
  ].join('\n');
  const json = {
    title: articleTitle,
    slug,
    canonicalUrl,
    coverImageUrl,
    insightImageUrl,
    workflowImageUrl,
    pinterestImageUrl,
    pinterestTitle: pack.pinterestTitle,
    pinterestDescription: pack.pinterestDescription,
    photoCredit: fm.photoCredit || '',
    photoCreditUrl: fm.photoCreditUrl || '',
    photoLicenseUrl: fm.photoLicenseUrl || '',
    summary,
    tags: [...new Set((fm.category + ' ' + articleTitle).toLowerCase().match(/[a-z0-9]+/g) || [])].filter((tag) => tag.length > 2).slice(0, 8),
    devtoMarkdown,
    blueskyPost: pack.blueskyPost,
  };
  const dir = path.join(root, 'social-export');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, slug + '.md'), md);
  await fs.writeFile(path.join(dir, slug + '.json'), JSON.stringify(json, null, 2) + '\n');
  await fs.rm(path.join(dir, slug + '.txt'), { force: true });
  console.log('Generated social-export/' + slug + '.md and .json');
  return json;
}
