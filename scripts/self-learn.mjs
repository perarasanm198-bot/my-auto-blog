import fs from 'node:fs/promises';
const report='data/gsc-report.csv';
try{
 const csv=await fs.readFile(report,'utf8'); const rows=csv.trim().split(/\r?\n/).slice(1).map(line=>line.split(','));
 const flagged=rows.map(r=>({query:r[0],clicks:+r[1],impressions:+r[2],ctr:+r[3],position:+r[4]})).filter(r=>r.impressions<50||(r.impressions>=50&&r.ctr<0.025)||(r.clicks>=5&&r.position>10));
 const output={generatedAt:new Date().toISOString(),source:report,flagged:flagged.slice(0,100),note:'CSV columns expected: query,clicks,impressions,ctr,position. CTR should be decimal, e.g. 0.025.'};
 await fs.mkdir('reports',{recursive:true});await fs.writeFile('reports/gsc-learning-report.json',JSON.stringify(output,null,2)+'\n');
 console.log(`Reviewed ${rows.length} rows; flagged ${flagged.length}. No URLs or article slugs were changed.`);
}catch(e){if(e.code==='ENOENT'){console.log('No data/gsc-report.csv found. Export a Search Console query report with columns query,clicks,impressions,ctr,position.');process.exit(0);}throw e;}