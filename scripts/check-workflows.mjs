import fs from 'node:fs/promises';
import path from 'node:path';
import yaml from 'js-yaml';

const dir = path.join(process.cwd(), '.github/workflows');
const files = (await fs.readdir(dir)).filter((file) => /\.(?:yml|yaml)$/i.test(file)).sort();
if (!files.length) throw new Error('No GitHub Actions workflow YAML files found.');
for (const file of files) {
  const fullPath = path.join(dir, file);
  const source = await fs.readFile(fullPath, 'utf8');
  const document = yaml.load(source, { filename: fullPath, json: false });
  if (!document || typeof document !== 'object' || !document.on || !document.jobs) {
    throw new Error('Workflow must define top-level on and jobs: ' + file);
  }
  console.log('Valid YAML: ' + file);
}
console.log('Parsed ' + files.length + ' workflow files with zero YAML errors.');