import fs from 'node:fs/promises';

const report = 'data/gsc-report.csv';
function parseCsvLine(line) {
  const cells=[]; let value=''; let quoted=false;
  for(let i=0;i<line.length;i++){
    const char=line[i];
    if(char==='"' && quoted && line[i+1]==='"'){value+='"';i++;}
    else if(char==='"') quoted=!quoted;
    else if(char===',' && !quoted){cells.push(value);value='';}
    else value+=char;
  }
  cells.push(value); return cells;
}
function number(value){return Number(String(value??'').replace('%','').trim())||0;}
try {
  const csv=await fs.readFile(report,'utf8');
  const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim());
  if(lines.length<2) throw new Error('CSV has a header but no data rows.');
  const headers=parseCsvLine(lines[0]).map(h=>h.trim().toLowerCase());
  const index=(...names)=>headers.findIndex(h=>names.includes(h));
  const queryIndex=index('query','top queries');
  const pageIndex=index('page','top pages','landing page');
  const clicksIndex=index('clicks');
  const impressionsIndex=index('impressions');
  const ctrIndex=index('ctr');
  const positionIndex=index('position','average position');
  if(queryIndex<0||clicksIndex<0||impressionsIndex<0||ctrIndex<0||positionIndex<0)
    throw new Error('CSV needs Query, Clicks, Impressions, CTR and Position columns. Export the Search Console Queries report.');
  const rows=lines.slice(1).map(parseCsvLine).map(c=>{
    const rawCtr=String(c[ctrIndex]??'').trim();
    const ctr=rawCtr.endsWith('%')?number(rawCtr)/100:number(rawCtr);
    return {query:c[queryIndex]||'',page:pageIndex>=0?(c[pageIndex]||''):null,clicks:number(c[clicksIndex]),impressions:number(c[impressionsIndex]),ctr,position:number(c[positionIndex])};
  }).filter(r=>r.query);
  const flagged=rows.map(r=>({...r,reasons:[
    ...(r.impressions>=50&&r.ctr<0.025?['High impressions with CTR below 2.5%']:[]),
    ...(r.clicks>=5&&r.position>10?['Some clicks but average position beyond 10']:[]),
    ...(r.impressions>=20&&r.clicks===0?['Impressions but no clicks']:[])
  ]})).filter(r=>r.reasons.length).sort((a,b)=>b.impressions-a.impressions).slice(0,100);
  const output={generatedAt:new Date().toISOString(),source:report,totalRows:rows.length,thresholds:{lowCtr:0.025,minImpressions:50},flagged,note:'Recommendations only. This report does not automatically rewrite articles, alter URLs or change learning rules. Review query intent and page relevance before editing.'};
  await fs.mkdir('reports',{recursive:true});
  await fs.writeFile('reports/gsc-learning-report.json',JSON.stringify(output,null,2)+'\n');
  console.log(`Reviewed ${rows.length} rows; flagged ${flagged.length} opportunities.`);
}catch(e){
  if(e.code==='ENOENT'){console.log('No data/gsc-report.csv found. Export a Search Console Queries CSV with Query, Clicks, Impressions, CTR and Position columns.');process.exit(0);}
  throw e;
}