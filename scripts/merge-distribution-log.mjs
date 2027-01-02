import fs from 'node:fs/promises';

const [mainPath, replayedPath, outputPath] = process.argv.slice(2);
if (!mainPath || !replayedPath || !outputPath) {
  throw new Error('Usage: node scripts/merge-distribution-log.mjs <main.json> <replayed.json> <output.json>');
}

const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const [mainLog, replayedLog] = await Promise.all([read(mainPath), read(replayedPath)]);
const merged = {
  ...mainLog,
  ...replayedLog,
  articles: { ...(mainLog.articles || {}) }
};

for (const [slug, replayedState] of Object.entries(replayedLog.articles || {})) {
  const mainState = merged.articles[slug] || {};
  const article = { ...mainState, ...replayedState };
  const platformNames = new Set([
    ...Object.keys(mainState).filter((key) => mainState[key] && typeof mainState[key] === 'object'),
    ...Object.keys(replayedState).filter((key) => replayedState[key] && typeof replayedState[key] === 'object')
  ]);
  for (const platform of platformNames) {
    const mainPlatform = mainState[platform];
    const replayedPlatform = replayedState[platform];
    if (!mainPlatform || !replayedPlatform) {
      article[platform] = replayedPlatform || mainPlatform;
      continue;
    }
    const mainAt = Date.parse(mainPlatform.at || mainPlatform.updatedAt || '');
    const replayedAt = Date.parse(replayedPlatform.at || replayedPlatform.updatedAt || '');
    article[platform] = replayedAt >= mainAt
      ? { ...mainPlatform, ...replayedPlatform }
      : { ...replayedPlatform, ...mainPlatform };
  }
  merged.articles[slug] = article;
}

await fs.writeFile(outputPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
console.log('Merged distribution status for ' + Object.keys(merged.articles).length + ' guide(s).');
