import fs from 'node:fs/promises';
import path from 'node:path';

const PAPER = '#FAF9F6';
const INK = '#18181B';
const FOREST = '#14532D';
const MUTED = '#57534E';
const clean = (value, max = 42) => String(value || '').replace(/[`*_<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const escapeXml = value => String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wrap = (value, max = 22) => {
  const words = clean(value, 64).split(' ');
  const lines = [''];
  for (const word of words) {
    const next = lines[lines.length - 1] ? lines[lines.length - 1] + ' ' + word : word;
    if (next.length > max && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines.slice(0, 2);
};

export function buildFlowSvg(slug, title, markdown = '') {
  const lines = [...markdown.matchAll(/^\s*\d+[.)]\s+(.+)$/gm)].map(match => clean(match[1], 42));
  const fallback = /price|cost|plan|pricing/i.test(title)
    ? ['Check current plans', 'Compare real limits', 'Test your workload', 'Choose with evidence']
    : /compare|versus|vs\./i.test(title)
      ? ['Define your needs', 'Compare capabilities', 'Test the workflow', 'Select the best fit']
      : ['Trigger the task', 'Process the input', 'Integrate the tools', 'Verify completion'];
  const steps = [0, 1, 2, 3].map(i => lines[i] || fallback[i]);
  const positions = [[54, 205], [410, 205], [54, 365], [410, 365]];
  const cards = steps.map((step, i) => {
    const [x, y] = positions[i];
    const textLines = wrap(step);
    const label = textLines.map((line, index) => `<text x="${x + 62}" y="${y + 63 + index * 25}" font-family="Arial,sans-serif" font-size="18" font-weight="700" fill="${INK}">${escapeXml(line)}</text>`).join('');
    return `<g><rect x="${x}" y="${y}" width="300" height="112" rx="12" fill="#FFFFFF" stroke="#E5E2DC" stroke-width="2"/><circle cx="${x + 32}" cy="${y + 34}" r="18" fill="${FOREST}"/><text x="${x + 32}" y="${y + 40}" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" font-weight="700" fill="#FFFFFF">${i + 1}</text>${label}</g>`;
  }).join('');
  const arrows = '<path d="M354 261h46m-10 -8 10 8 -10 8" fill="none" stroke="' + FOREST + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M560 322v35m-8 -10 8 10 8 -10" fill="none" stroke="' + FOREST + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M410 421h-46m10 -8 -10 8 10 8" fill="none" stroke="' + FOREST + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="auto" viewBox="0 0 800 600" role="img" aria-labelledby="title desc"><title id="title">${escapeXml(title)} workflow</title><desc id="desc">Four-step workflow: ${steps.map(escapeXml).join(', ')}.</desc><rect width="800" height="600" fill="${PAPER}"/><text x="54" y="62" font-family="Arial,sans-serif" font-size="14" letter-spacing="3" fill="${FOREST}">TECHFIND360 · FIELD GUIDE</text><text x="54" y="115" font-family="Arial,sans-serif" font-size="30" font-weight="700" fill="${INK}">A practical four-step path</text><text x="54" y="151" font-family="Arial,sans-serif" font-size="16" fill="${MUTED}">From the first signal to a checked outcome.</text>${cards}${arrows}<rect x="54" y="520" width="692" height="48" rx="8" fill="#EDEBE5"/><text x="76" y="550" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="${FOREST}">TRIGGER  →  PROCESS  →  INTEGRATE  →  COMPLETE</text></svg>`;
}

export async function writeArticleVisuals({ root = process.cwd(), slug, title, markdown }) {
  const dir = path.join(root, 'public/images/diagrams');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${slug}-flow.svg`);
  await fs.writeFile(file, buildFlowSvg(slug, title, markdown), 'utf8');
  return `/images/diagrams/${slug}-flow.svg`;
}
