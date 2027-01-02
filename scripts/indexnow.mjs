import { readdir } from 'node:fs/promises';
import path from 'node:path';
import config from '../src/data/site-config.json' with { type: 'json' };

const site=new URL(process.env.SITE_URL||config.siteUrl);
const key=process.env.INDEXNOW_KEY||config.indexNowKey;
const supplied=process.argv[2]?[process.argv[2]]:await readdir('src/content/guides');
const slugs=supplied.map(file=>path.basename(file).replace(/\.md$/,'')).filter(slug=>/^[a-z0-9-]+$/.test(slug));
const urlList=[...new Set(slugs.map(slug=>new URL(`/guides/${slug}/`,site).href))];
if(!urlList.length){console.log('No guide URLs to submit.');process.exit(0);}
const keyLocation=new URL(`/${key}.txt`,site).href;
const response=await fetch('https://api.indexnow.org/indexnow',{
 method:'POST',
 headers:{'content-type':'application/json; charset=utf-8'},
 body:JSON.stringify({host:site.hostname,key,keyLocation,urlList})
});
if(!response.ok && response.status!==202){
 const body=await response.text();
 throw new Error(`IndexNow HTTP ${response.status}: ${body.slice(0,300)}`);
}
console.log(`IndexNow accepted ${urlList.length} guide URL(s) (HTTP ${response.status}).`);
for(const url of urlList) console.log(url);
