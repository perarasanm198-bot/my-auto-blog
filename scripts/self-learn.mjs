import fs from 'node:fs/promises';

const csvPath = 'data/gsc-report.csv';
const reportJsonPath = 'reports/gsc-learning-report.json';
const reportMdPath = 'reports/gsc-learning-report.md';

function parseCsvLine(line) {
  const cells = []; let value = ''; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { cells.push(value.trim().replace(/^"|"$/g, '')); value = ''; }
    else value += char;
  }
  cells.push(value.trim().replace(/^"|"$/g, ''));
  return cells.map(cell => cell.trim());
}
function numeric(value) {
  const cleaned = String(value ?? '').replace(/,/g, '').trim();
  return Number(cleaned) || 0;
}
function normalizeCtr(value) {
  const raw = String(value ?? '').trim().replace(/,/g, '');
  if (!raw) return 0;
  if (raw.endsWith('%')) return numeric(raw.slice(0, -1)) / 100;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return parsed > 1 ? parsed / 100 : parsed;
}
const markdownTable = (rows) => rows.length
  ? ['| Query | Clicks | Impressions | CTR | Position | Notes |','|---|---:|---:|---:|---:|---|',...rows.map(r=>`| ${r.query.replace(/\|/g,'\\|')} | ${r.clicks} | ${r.impressions} | ${(r.ctr*100).toFixed(2)}% | ${r.position.toFixed(1)} | ${r.reasons.join('; ')} |`)].join('\n')
  : '_No opportunities met the current thresholds._';

await fs.mkdir('reports', { recursive: true });
let csv;
try { csv = await fs.readFile(csvPath, 'utf8'); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  await fs.writeFile(reportMdPath, '# GSC learning report\n\nNo `data/gsc-report.csv` file was found. Export a Search Console Queries CSV containing Query, Clicks, Impressions, CTR and Position, save it at that path, then run `npm run learn`.\n');
  console.log('No Search Console CSV found; wrote setup instructions to reports/gsc-learning-report.md.');
  process.exit(0);
}
const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
if (lines.length < 2) throw new Error('CSV has a header but no data rows.');
const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase().replace(/\s+/g, ' ').trim());
const index = (...names) => headers.findIndex(h => names.includes(h));
const queryIndex = index('query', 'top queries');
const pageIndex = index('page', 'top pages', 'landing page');
const clicksIndex = index('clicks'), impressionsIndex = index('impressions');
const ctrIndex = index('ctr'), positionIndex = index('position', 'average position');
if ([queryIndex, clicksIndex, impressionsIndex, ctrIndex, positionIndex].some(i => i < 0))
  throw new Error('CSV needs Query, Clicks, Impressions, CTR and Position columns.');
const rows = lines.slice(1).map(parseCsvLine).map(c => ({
  query: c[queryIndex] || '', page: pageIndex >= 0 ? (c[pageIndex] || null) : null,
  clicks: numeric(c[clicksIndex]), impressions: numeric(c[impressionsIndex]),
  ctr: normalizeCtr(c[ctrIndex]), position: numeric(c[positionIndex])
})).filter(r => r.query);
const flagged = rows.map(r => ({ ...r, reasons: [
  ...(r.impressions >= 50 && r.ctr < 0.025 ? ['High impressions with CTR below 2.5%'] : []),
  ...(r.clicks >= 5 && r.position > 10 ? ['Some clicks but average position beyond 10'] : []),
  ...(r.impressions >= 20 && r.clicks === 0 ? ['Impressions but no clicks'] : [])
]})).filter(r => r.reasons.length).sort((a,b) => b.impressions-a.impressions).slice(0,100);

const rulesPath = 'src/data/learning-rules.json';
const learning = JSON.parse(await fs.readFile(rulesPath, 'utf8'));
if (!Array.isArray(learning.rules)) throw new Error('learning-rules.json must contain a rules array.');
let aiIdeas = { titles: [], newRules: [] };
const apiKey = process.env.GEMINI_API_KEY;
if (apiKey && flagged.length) {
  const prompt = `Analyze these Google Search Console query opportunities for an editorial AI tools blog. Create improved, accurate, non-clickbait page titles and opening hooks for up to 8 relevant queries. Also suggest at most 2 general editorial rules to improve search-result relevance and reader satisfaction. Do not invent facts, guarantees, statistics or tool capabilities. Never propose URL or slug changes. Return only valid JSON with shape {"titles":[{"query":"...","suggestedTitle":"...","openingHook":"..."}],"newRules":["..."]}. Data: ${JSON.stringify(flagged.slice(0,20))}`;
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.35, responseMimeType: 'application/json' } })
  });
  if (!response.ok) throw new Error(`Gemini learning request failed: HTTP ${response.status} ${(await response.text()).slice(0,300)}`);
  const payload = await response.json();
  const raw = payload.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('').trim() || '{}';
  try { aiIdeas = JSON.parse(raw.replace(/^\`\`\`(?:json)?\s*/i,'').replace(/\s*\`\`\`$/,'')); }
  catch { throw new Error('Gemini returned invalid JSON for title and hook suggestions.'); }
  aiIdeas.titles = Array.isArray(aiIdeas.titles) ? aiIdeas.titles.slice(0,8) : [];
  const seen = new Set(learning.rules.map(rule => String(rule).trim().toLowerCase()));
  const additions = (Array.isArray(aiIdeas.newRules) ? aiIdeas.newRules : [])
    .map(rule => String(rule).trim()).filter(rule => rule && !seen.has(rule.toLowerCase())).slice(0,2);
  learning.rules.push(...additions);
  if (additions.length) await fs.writeFile(rulesPath, JSON.stringify(learning, null, 2) + '\n');
}
const output = {
  generatedAt: new Date().toISOString(), source: csvPath, totalRows: rows.length,
  thresholds: { lowCtr: 0.025, minImpressions: 50 }, flagged,
  aiTitleAndHookSuggestions: aiIdeas.titles,
  newRulesAdded: (aiIdeas.newRules || []).filter(rule => learning.rules.includes(rule)).slice(0,2),
  note: 'Suggestions only. Existing article slugs are never renamed. Review all titles, hooks and rules before publication.'
};
await fs.writeFile(reportJsonPath, JSON.stringify(output, null, 2) + '\n');
const md = `# GSC learning report

Generated: ${output.generatedAt}

- Rows analysed: **${rows.length}**
- Opportunities flagged: **${flagged.length}**
- Low CTR threshold: **2.5%**
- AI title/hook suggestions: **${output.aiTitleAndHookSuggestions.length}**
- New editorial rules added: **${output.newRulesAdded.length}**

## Search opportunities

${markdownTable(flagged)}

## AI title and opening-hook suggestions

${output.aiTitleAndHookSuggestions.length ? output.aiTitleAndHookSuggestions.map(item=>`### ${item.query}\n\n- Suggested title: ${item.suggestedTitle}\n- Opening hook: ${item.openingHook}\n`).join('\n') : '_No AI suggestions generated. Set GEMINI_API_KEY and rerun to enable them._'}

## Editorial rule additions

${output.newRulesAdded.length ? output.newRulesAdded.map(rule=>`- ${rule}`).join('\n') : '_No new deduplicated rules added._'}

> These are editorial suggestions, not automatic article edits. Review search intent and accuracy before publishing. Existing URLs and slugs are left unchanged.
`;
await fs.writeFile(reportMdPath, md);
console.log(`Analysed ${rows.length} rows; flagged ${flagged.length}; wrote JSON and Markdown reports.`);
