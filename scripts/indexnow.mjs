import { readFile } from 'node:fs/promises';
import path from 'node:path';
import config from '../src/data/site-config.json' with { type: 'json' };

const file=process.argv[2];
if(!file){console.log('No generated guide supplied; skipping IndexNow.');process.exit(0);}
const slug=path.basename(file).replace(/\.md$/,'');
if(!/^[a-z0-9-]+$/.test(slug)){console.log('Invalid guide slug; skipping IndexNow.');process.exit(0);}
const site=new URL(process.env.SITE_URL||config.siteUrl);
const key=process.env.INDEXNOW_KEY||config.indexNowKey;
const articleUrl=new URL(`/guides/${slug}/`,site).href;
const keyLocation=new URL(`/${key}.txt`,site).href;
const response=await fetch('https://api.indexnow.org/indexnow',{
 method:'POST',
 headers:{'content-type':'application/json; charset=utf-8'},
 body:JSON.stringify({host:site.hostname,key,keyLocation,urlList:[articleUrl]})
});
if(!response.ok && response.status!==202){
 const body=await response.text();
 throw new Error(`IndexNow HTTP ${response.status}: ${body.slice(0,300)}`);
}
console.log(`IndexNow accepted ${articleUrl} (HTTP ${response.status}).`);
