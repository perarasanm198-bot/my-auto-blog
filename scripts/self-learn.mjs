import fs from 'node:fs/promises';

const csvPath = 'data/gsc-report.csv';
const reportJsonPath = 'reports/gsc-learning-report.json';
const reportMdPath = 'reports/gsc-learning-report.md';
const rulesPath = 'src/data/learning-rules.json';
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

function parseCsvLine(line) {
  const cells = []; let value = ''; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { cells.push(value.trim()); value = ''; }
    else value += char;
  }
  cells.push(value.trim());
  return cells.map(cell => cell.replace(/^"|"$/g, '').trim());
}
const numeric = value => Number(String(value ?? '').replace(/,/g, '').trim()) || 0;
function normalizeCtr(value) {
  const raw = String(value ?? '').trim().replace(/,/g, '');
  if (!raw) return 0;
  if (raw.endsWith('%')) return numeric(raw.slice(0, -1)) / 100;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? (parsed > 1 ? parsed / 100 : parsed) : 0;
}
const table = rows => rows.length
  ? ['| Query | Clicks | Impressions | CTR | Position | Notes |', '|---|---:|---:|---:|---:|---|', ...rows.map(row => `| ${row.query.replace(/\|/g, '\\|')} | ${row.clicks} | ${row.impressions} | ${(row.ctr * 100).toFixed(2)}% | ${row.position.toFixed(1)} | ${row.reasons.join('; ')} |`)].join('\n')
  : '_No opportunities met the current thresholds._';

await fs.mkdir('reports', { recursive: true });
let csv;
try { csv = await fs.readFile(csvPath, 'utf8'); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const message = '# GSC learning report\n\nNo `data/gsc-report.csv` file was found. Export a Search Console Queries CSV containing Query, Clicks, Impressions, CTR and Position, save it at that path, then run `npm run learn`.\n';
  await fs.writeFile(reportMdPath, message);
  console.log('No Search Console CSV found; wrote setup instructions.');
  process.exit(0);
}
const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
if (lines.length < 2) throw new Error('CSV has a header but no data rows.');
const headers = parseCsvLine(lines[0]).map(header => header.toLowerCase().replace(/\s+/g, ' ').trim());
const index = (...names) => headers.findIndex(header => names.includes(header));
const queryIndex = index('query', 'top queries');
const pageIndex = index('page', 'top pages', 'landing page');
const clicksIndex = index('clicks'), impressionsIndex = index('impressions');
const ctrIndex = index('ctr'), positionIndex = index('position', 'average position');
if ([queryIndex, clicksIndex, impressionsIndex, ctrIndex, positionIndex].some(i => i < 0)) {
  throw new Error('CSV needs Query, Clicks, Impressions, CTR and Position columns.');
}
const rows = lines.slice(1).map(parseCsvLine).map(cells => ({
  query: cells[queryIndex] || '', page: pageIndex >= 0 ? (cells[pageIndex] || null) : null,
  clicks: numeric(cells[clicksIndex]), impressions: numeric(cells[impressionsIndex]),
  ctr: normalizeCtr(cells[ctrIndex]), position: numeric(cells[positionIndex])
})).filter(row => row.query);
const flagged = rows.map(row => ({ ...row, reasons: [
  ...(row.impressions >= 50 && row.ctr < 0.025 ? ['High impressions with CTR below 2.5%'] : []),
  ...(row.clicks >= 5 && row.position > 10 ? ['Some clicks but average position beyond 10'] : []),
  ...(row.impressions >= 20 && row.clicks === 0 ? ['Impressions but no clicks'] : [])
] })).filter(row => row.reasons.length).sort((a, b) => b.impressions - a.impressions).slice(0, 100);
const highCtr = rows.filter(row => row.impressions >= 20 && row.clicks >= 3 && row.ctr >= 0.05)
  .sort((a, b) => b.ctr - a.ctr || b.clicks - a.clicks).slice(0, 20);
const learning = JSON.parse(await fs.readFile(rulesPath, 'utf8'));
if (!Array.isArray(learning.rules)) throw new Error('learning-rules.json must contain a rules array.');
const apiKey = process.env.GEMINI_API_KEY;
let aiIdeas = { titles: [], newRules: [] };
let addedRules = [];
if (apiKey) {
  const prompt = `You are analysing Google Search Console data for an editorial AI tools and automation blog. Create up to 8 accurate, non-clickbait title and opening-hook suggestions for flagged queries. Also propose at most 2 reusable editorial rules specifically derived from patterns in the high-CTR queries: rules should help future articles reproduce the intent match and reader value, not manipulate rankings. Do not invent facts, guarantees or statistics. Never propose URL or slug changes. Return only JSON with shape {"titles":[{"query":"...","suggestedTitle":"...","openingHook":"..."}],"newRules":["..."]}. Flagged queries: ${JSON.stringify(flagged.slice(0, 20))}. High-CTR examples: ${JSON.stringify(highCtr)}`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.35, responseMimeType: 'application/json', maxOutputTokens: 2500 } })
  });
  if (!response.ok) throw new Error(`Gemini learning request failed: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
  const payload = await response.json();
  const raw = payload.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim() || '{}';
  const clean = raw.replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '');
  try { aiIdeas = JSON.parse(clean); } catch { throw new Error('Gemini returned invalid JSON for learning suggestions.'); }
  aiIdeas.titles = Array.isArray(aiIdeas.titles) ? aiIdeas.titles.slice(0, 8) : [];
  const existing = new Set(learning.rules.map(rule => String(rule).trim().toLowerCase()));
  for (const candidate of (Array.isArray(aiIdeas.newRules) ? aiIdeas.newRules : [])) {
    const rule = String(candidate).trim();
    const key = rule.toLowerCase();
    if (rule && highCtr.length > 0 && !existing.has(key) && addedRules.length < 2) {
      addedRules.push(rule);
      existing.add(key);
    }
  }
  if (addedRules.length) {
    learning.rules.push(...addedRules);
    await fs.writeFile(rulesPath, JSON.stringify(learning, null, 2) + '\n');
  }
}
const output = {
  generatedAt: new Date().toISOString(), source: csvPath, totalRows: rows.length,
  thresholds: { lowCtr: 0.025, minImpressions: 50, highCtr: 0.05, highCtrMinImpressions: 20 },
  flagged, highCtrExamples: highCtr, aiTitleAndHookSuggestions: aiIdeas.titles,
  newRulesAdded: addedRules,
  note: 'Suggestions only. Existing article slugs and URLs are never renamed. Review all titles, hooks and rules before publication.'
};
await fs.writeFile(reportJsonPath, JSON.stringify(output, null, 2) + '\n');
const md = `# GSC learning report

Generated: ${output.generatedAt}

- Rows analysed: **${rows.length}**
- Opportunities flagged: **${flagged.length}**
- High-CTR examples: **${highCtr.length}**
- Low CTR threshold: **2.5%**
- AI title/hook suggestions: **${output.aiTitleAndHookSuggestions.length}**
- New deduplicated rules added: **${output.newRulesAdded.length}**

## Search opportunities

${table(flagged)}

## High-CTR query examples

${table(highCtr.map(row => ({ ...row, reasons: ['High-CTR example used to inform editorial rules'] })))}

## AI title and opening-hook suggestions

${output.aiTitleAndHookSuggestions.length ? output.aiTitleAndHookSuggestions.map(item => `### ${item.query}\n\n- Suggested title: ${item.suggestedTitle}\n- Opening hook: ${item.openingHook}\n`).join('\n') : '_No AI suggestions generated. Set GEMINI_API_KEY and provide GSC data to enable them._'}

## Editorial rule additions

${output.newRulesAdded.length ? output.newRulesAdded.map(rule => `- ${rule}`).join('\n') : '_No new deduplicated rules added._'}

> These are editorial suggestions, not automatic article edits. Existing URLs and slugs are left unchanged.
`;
await fs.writeFile(reportMdPath, md);
console.log(`Analysed ${rows.length} rows; flagged ${flagged.length}; high CTR ${highCtr.length}; added ${addedRules.length} rule(s); wrote JSON and Markdown reports.`);
