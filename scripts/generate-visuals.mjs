import fs from 'node:fs/promises';
import path from 'node:path';

const PAPER = '#FAF9F6';
const INK = '#18181B';
const FOREST = '#14532D';
const clean = (value, max = 34) => String(value || '').replace(/[`*_<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const escapeXml = value => String(value).replace(/[&<>\"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;' }[c]));

export function buildFlowSvg(slug, title, markdown = '') {
  const lines = [...markdown.matchAll(/^\s*\d+[.)]\s+(.+)$/gm)].map(match => clean(match[1].replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'), 28));
  const fallback = /price|cost|plan|pricing/i.test(title) ? ['Check current plans', 'Compare real limits', 'Test your workload', 'Choose with evidence'] : /compare|versus|vs\./i.test(title) ? ['Define your needs', 'Compare capabilities', 'Test the workflow', 'Select the best fit'] : ['Trigger the task', 'Process the input', 'Connect the tools', 'Verify completion'];
  const steps = [0,1,2,3].map(i => lines[i] || fallback[i]);
  const cards = steps.map((step, i) => { const x = 54 + i * 282; return `<g><rect x=\"${x}\" y=\"190\" width=\"238\" height=\"132\" rx=\"12\" fill=\"#FFFFFF\" stroke=\"#E5E2DC\"/><circle cx=\"${x+28}\" cy=\"218\" r=\"15\" fill=\"${FOREST}\"/><text x=\"${x+28}\" y=\"223\" text-anchor=\"middle\" font-family=\"Arial,sans-serif\" font-size=\"14\" font-weight=\"700\" fill=\"#FFFFFF\">${i+1}</text><text x=\"${x+20}\" y=\"270\" font-family=\"Arial,sans-serif\" font-size=\"18\" font-weight=\"700\" fill=\"${INK}\">${escapeXml(step)}</text></g>${i<3?`<path d=\"M${x+244} 256h32m-8 -7 8 7 -8 7\" fill=\"none\" stroke=\"${FOREST}\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>`:''}`; }).join('');
  return `<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1200\" height=\"900\" viewBox=\"0 0 1200 900\" role=\"img\" aria-labelledby=\"title desc\"><title id=\"title\">${escapeXml(title)} workflow</title><desc id=\"desc\">Four-step workflow: ${steps.map(escapeXml).join(', ')}.</desc><rect width=\"1200\" height=\"900\" fill=\"${PAPER}\"/><text x=\"54\" y=\"92\" font-family=\"Arial,sans-serif\" font-size=\"18\" letter-spacing=\"4\" fill=\"${FOREST}\">TECHFIND360 · FIELD GUIDE</text><text x=\"54\" y=\"145\" font-family=\"Arial,sans-serif\" font-size=\"34\" font-weight=\"700\" fill=\"${INK}\">A practical four-step path</text>${cards}<path d=\"M54 390h1092\" stroke=\"#E5E2DC\"/><text x=\"54\" y=\"455\" font-family=\"Arial,sans-serif\" font-size=\"20\" fill=\"#57534E\">Keep each step observable, testable and easy to review.</text><rect x=\"54\" y=\"510\" width=\"1092\" height=\"190\" rx=\"14\" fill=\"#F1EFEB\"/><text x=\"84\" y=\"570\" font-family=\"Arial,sans-serif\" font-size=\"17\" font-weight=\"700\" fill=\"${FOREST}\">EDITORIAL CHECK</text><text x=\"84\" y=\"620\" font-family=\"Arial,sans-serif\" font-size=\"22\" fill=\"${INK}\">Confirm inputs · verify outputs · keep a human fallback</text></svg>`;
}

export async function writeArticleVisuals({ root = process.cwd(), slug, title, markdown }) {
  const dir = path.join(root, 'public/images/diagrams');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${slug}-flow.svg`);
  await fs.writeFile(file, buildFlowSvg(slug, title, markdown), 'utf8');
  return `/images/diagrams/${slug}-flow.svg`;
}