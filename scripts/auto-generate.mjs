import fs from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd(), queuePath=path.join(root,'src/data/topic-queue.json');
const queue=JSON.parse(await fs.readFile(queuePath,'utf8'));
const rules=JSON.parse(await fs.readFile(path.join(root,'src/data/learning-rules.json'),'utf8'));
const files=await fs.readdir(path.join(root,'src/content/guides'));
const existing=new Set(files.map(x=>x.replace(/\.md$/,'').toLowerCase()));
const topic=queue.find(x=>x.status==='queued'&&!existing.has(x.slug.toLowerCase()));
if(!topic){console.log('No queued topic remains.');process.exit(0);}
const key=process.env.GEMINI_API_KEY;
if(!key){console.log('GEMINI_API_KEY is not configured; safely skipping generation.');process.exit(0);}
const model=process.env.GEMINI_MODEL||'gemini-3.5-flash-lite';
const prompt=`Write a genuinely useful, balanced editorial guide in Markdown for TechFind360.
Topic: ${topic.titleIdea}
Primary keyword: ${topic.keyword}
Search intent: ${topic.intent}
Category: ${topic.category}
Rules: ${rules.rules.join('; ')}
Avoid these phrases: ${rules.bannedFiller.join(', ')}
Requirements: 1,200-1,700 words; clear direct opening; concise TL;DR; practical sections; honest trade-offs; explain who should NOT use the recommended approach; no invented prices, benchmarks, personal testing claims, quotes or citations; say when facts need verification; include comparison table if relevant; actionable steps; four useful FAQs; end with a short conclusion. Do not include YAML frontmatter or a top-level H1 title (the page template supplies it). Return only Markdown.`;
let response, lastError;
for(let attempt=0;attempt<3;attempt++){
 try{
  const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.65,maxOutputTokens:6500}})});
  if(!res.ok){const body=await res.text();throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0,400)}`);}
  const data=await res.json(); response=data.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('\n').trim();
  if(!response)throw new Error('Gemini returned empty content.');
  break;
 }catch(e){lastError=e;if(attempt<2)await new Promise(r=>setTimeout(r,1500*(attempt+1)));}
}
if(!response)throw lastError||new Error('Generation failed');
if(response.startsWith('```'))response=response.replace(/^\`\`\`(?:markdown)?\s*/i,'').replace(/\s*\`\`\`$/,'');
response=response.replace(/^\s*#\s+[^\n]+\s*(?:\r?\n)+/,'').trim();
const frontmatter=`---\ntitle: ${JSON.stringify(topic.titleIdea)}\ndescription: ${JSON.stringify(`A practical, balanced guide to ${topic.keyword}, including trade-offs and steps.`)}\npubDate: ${new Date().toISOString().slice(0,10)}\ncategory: ${JSON.stringify(topic.category)}\nauthor: "TechFind360 Editorial"\n---\n\n`;
await fs.writeFile(path.join(root,'src/content/guides',topic.slug+'.md'),frontmatter+response+'\n','utf8');
topic.status='published';topic.publishedAt=new Date().toISOString();
await fs.writeFile(queuePath,JSON.stringify(queue,null,2)+'\n');
const out=path.join(root,'social-export');await fs.mkdir(out,{recursive:true});
await fs.writeFile(path.join(out,topic.slug+'.txt'),`X / LinkedIn draft angles for: ${topic.titleIdea}\n\nCreate a short post using the article's strongest practical insight. Verify every claim and add the canonical article URL after deployment.\n\nShort video idea: explain one trade-off in under 45 seconds.\n`);
console.log('Generated:',topic.slug);