import fs from 'node:fs/promises';
import path from 'node:path';
import { generateSocialPack } from './social-pack.mjs';
const slugArg=process.argv.indexOf('--slug'),requested=slugArg>=0?process.argv[slugArg+1]:null;
if(!process.env.GEMINI_API_KEY)throw Error('GEMINI_API_KEY is required to generate missing social packs.');
const model=process.env.GEMINI_MODEL||'gemini-3.5-flash-lite';
async function gemini(contents,generationConfig={}){const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent?key='+process.env.GEMINI_API_KEY,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents,generationConfig})});if(!r.ok)throw Error('Gemini HTTP '+r.status+': '+(await r.text()).slice(0,300));const d=await r.json(),t=d.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('\n').trim();if(!t)throw Error('Gemini returned empty content');return t;}
const files=(await fs.readdir('src/content/guides')).filter(f=>f.endsWith('.md'));const slugs=requested?[requested]:files.map(f=>f.slice(0,-3));
for(const slug of slugs){if(!files.includes(slug+'.md'))throw Error('Guide not found: '+slug);try{await fs.access(path.join('social-export',slug+'.json'));console.log('Already exists: '+slug);continue;}catch{}const markdown=await fs.readFile(path.join('src/content/guides',slug+'.md'),'utf8');const title=markdown.match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1]?.replace(/^["']|["']$/g,'');await generateSocialPack({root:process.cwd(),slug,title,markdown,gemini,siteUrl:process.env.SITE_URL||'https://techfind360.pages.dev'});}
