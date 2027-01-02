import fs from 'node:fs/promises';
import path from 'node:path';
import config from '../src/data/site-config.json' with { type: 'json' };
const root=process.cwd(), dir=path.join(root,'src/content/guides');
const files=(await fs.readdir(dir)).filter(name=>name.endsWith('.md'));
const read=(source,key)=>{const match=source.match(new RegExp('^'+key+':\s*(.*)$','m'));if(!match)return '';let value=match[1].trim();if(value.startsWith('"')&&value.endsWith('"')){try{return JSON.parse(value)}catch{}}return value.replace(/^['"]|['"]$/g,'');};
const guides=[];
for(const file of files){const source=await fs.readFile(path.join(dir,file),'utf8');if(/^draft:\s*true/m.test(source))continue;const slug=file.replace(/\.md$/,'');const title=read(source,'title')||slug.replace(/-/g,' ');const date=read(source,'updatedDate')||read(source,'pubDate');guides.push({slug,title,description:read(source,'description'),category:read(source,'category'),date});}
guides.sort((a,b)=>Date.parse(b.date||0)-Date.parse(a.date||0));
const digest={generatedAt:new Date().toISOString(),siteUrl:process.env.SITE_URL||config.siteUrl,guides:guides.slice(0,7).map(item=>({...item,url:'/guides/'+item.slug+'/'}))};
const destination=path.join(root,'src/data/weekly-digest.json');
const publicDestination=path.join(root,'public/weekly-digest.json');
await fs.mkdir(path.dirname(publicDestination),{recursive:true});
const output=JSON.stringify(digest,null,2)+'\n';
await fs.writeFile(destination,output,'utf8');
await fs.writeFile(publicDestination,output,'utf8');
console.log('Generated weekly digest with '+digest.guides.length+' guides.');
