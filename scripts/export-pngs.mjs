import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
const root=process.cwd(), guidesDir=path.join(root,'src/content/guides'), publicDir=path.join(root,'public'), outputDir=path.join(publicDir,'images/png');
export async function ensurePngCopy(publicImagePath){
 const clean=String(publicImagePath||'').split(/[?#]/)[0];
 if(!clean.startsWith('/images/')||!clean.toLowerCase().endsWith('.svg'))return publicImagePath;
 const relative=clean.replace(/^\/images\//,''),source=path.join(publicDir,'images',relative),targetRelative=relative.replace(/\.svg$/i,'.png'),target=path.join(outputDir,targetRelative);
 await fs.mkdir(path.dirname(target),{recursive:true});
 let render=true;try{const[a,b]=await Promise.all([fs.stat(source),fs.stat(target)]);render=b.mtimeMs<a.mtimeMs||b.size<=5120;}catch{}
 if(render)await sharp(source,{density:192}).resize({width:1200}).png({compressionLevel:9,adaptiveFiltering:true}).toFile(target);
 const stat=await fs.stat(target);if(stat.size<=5120)throw Error('PNG output <= 5KB: '+target);
 return '/images/png/'+targetRelative.replaceAll(path.sep,'/');
}
const refs=new Set();
for(const file of (await fs.readdir(guidesDir)).filter(x=>x.endsWith('.md'))){const md=await fs.readFile(path.join(guidesDir,file),'utf8');for(const m of md.matchAll(/(?:coverImage|heroImage|proofImage):\s*['"]?(\/images\/[^\s'"#]+\.svg)|(?:src=['"]|\]\()\s*(\/images\/[^\s'"\)]+\.svg)/gi))refs.add(m[1]||m[2]);}
for(const ref of refs){const png=await ensurePngCopy(ref);console.log(ref+' -> '+png);}
console.log('Exported '+refs.size+' SVG images to PNG.');
