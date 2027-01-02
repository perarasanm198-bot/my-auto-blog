import fs from 'node:fs/promises';
import path from 'node:path';
import { selectNextPendingGuide } from './pending-guides.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec=promisify(execFile),site=(process.env.SITE_URL||'https://techfind360.pages.dev').replace(/\/+$/,'');
const ix=process.argv.indexOf('--slug'),requested=ix>=0?process.argv[ix+1]:null,force=process.argv.includes('--force');if(ix>=0&&!/^[a-z0-9-]+$/.test(requested||''))throw Error('Invalid --slug');
const queue=JSON.parse(await fs.readFile('src/data/topic-queue.json','utf8'));const logPath='src/data/distribution-log.json';let log={};try{log=JSON.parse(await fs.readFile(logPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}log.articles||={};
let slug=requested||await selectNextPendingGuide({root:process.cwd(),env:process.env});if(!slug){console.log('No published guide needs distribution for the configured destinations.');process.exit(0);}
const jsonPath=path.join('social-export',slug+'.json');try{await fs.access(jsonPath);}catch{console.log('Generating missing social pack for '+slug);await exec(process.execPath,['scripts/generate-backfill-social.mjs','--slug',slug],{env:process.env});}const item=JSON.parse(await fs.readFile(jsonPath,'utf8'));const liveResponse=await fetch(item.canonicalUrl);if(liveResponse.status!==200)throw Error('Canonical guide is not live (HTTP '+liveResponse.status+'); refusing syndication.');if(!item.coverImageUrl)throw Error('Missing coverImageUrl; regenerate social pack.');let imageResponse, imageType = '';
for (let attempt = 1; attempt <= 15; attempt++) {
  imageResponse = await fetch(item.coverImageUrl, { cache: 'no-store' });
  imageType = imageResponse.headers.get('content-type') || '';
  if (imageResponse.status === 200 && /^image\\/png(?:;|$)/i.test(imageType)) break;
  console.warn('Cover PNG not ready (attempt ' + attempt + '/15): HTTP ' + imageResponse.status + ' / ' + imageType);
  if (attempt < 15) await new Promise((resolve) => setTimeout(resolve, 10000));
}
if (!imageResponse || imageResponse.status !== 200 || !/^image\\/png(?:;|$)/i.test(imageType)) {
  throw Error('Cover PNG was not deployed as image/png after 15 checks: HTTP ' + (imageResponse?.status || 'unknown') + ' / ' + imageType);
}if(!item.blueskyPost.includes(item.canonicalUrl))throw Error('Bluesky post must contain the canonical URL.');const state=log.articles[slug]||{};log.articles[slug]=state;const tags=[...new Set((item.tags||[]).map(x=>String(x).toLowerCase().replace(/[^a-z0-9]/g,'')).filter(x=>x.length>=2&&x.length<=20))];
async function devto(){if(!process.env.DEVTO_API_KEY){console.log('Skipping Dev.to: secret not configured');return;}let id=state.devto?.id;if(state.devto?.status==='published'&&!force){console.log('Skipping Dev.to: already syndicated');return;}if(state.devto?.status==='published'&&force&&!id){const list=await fetch('https://dev.to/api/articles/me/published',{headers:{'api-key':process.env.DEVTO_API_KEY}});if(!list.ok)throw Error('Dev.to article lookup HTTP '+list.status);const items=await list.json();id=items.find(x=>x.canonical_url===item.canonicalUrl||x.url===state.devto?.url||x.url===item.canonicalUrl)?.id;}const payload={article:{title:item.title,published:true,body_markdown:item.devtoMarkdown,canonical_url:item.canonicalUrl,main_image:item.coverImageUrl,tags:tags.slice(0,4),description:item.summary}};let r;if(state.devto?.status==='published'&&force){if(!id)throw Error('Existing Dev.to article ID not found; refusing to create duplicate.');r=await fetch('https://dev.to/api/articles/'+id,{method:'PUT',headers:{'api-key':process.env.DEVTO_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(payload)});}else{r=await fetch('https://dev.to/api/articles',{method:'POST',headers:{'api-key':process.env.DEVTO_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(payload)});}if(!r.ok)throw Error('Dev.to HTTP '+r.status+': '+(await r.text()).slice(0,300));const result=await r.json();if(!result.url)throw Error('Dev.to response missing URL');state.devto={status:'published',id:result.id||id,url:result.url,at:new Date().toISOString()};console.log((force?'Updated':'Published')+' Dev.to: '+result.url);}async function hashnode(){if(!process.env.HASHNODE_TOKEN||!process.env.HASHNODE_PUB_ID){console.log('Skipping Hashnode: secret not configured');return;}if(state.hashnode?.status==='published'){console.log('Skipping Hashnode: already syndicated');return;}const endpoint='https://gql.hashnode.com',headers={Authorization:process.env.HASHNODE_TOKEN,'Content-Type':'application/json'};const tq='query { publication(id: "'+process.env.HASHNODE_PUB_ID+'") { tags(first: 50) { edges { node { id name slug } } } } }';const tr=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({query:tq})});const td=await tr.json();if(!tr.ok||td.errors)throw Error('Hashnode tag lookup failed: '+JSON.stringify(td.errors||td).slice(0,300));const edges=td.data?.publication?.tags?.edges||[];const selected=tags.map(t=>edges.find(e=>e.node.slug===t||e.node.name.toLowerCase().replace(/[^a-z0-9]/g,'')===t)?.node.id).filter(Boolean).slice(0,5).map(_id=>({_id}));const mutation='mutation PublishPost($input: PublishPostInput!) { publishPost(input: $input) { post { url } } }';const input={publicationId:process.env.HASHNODE_PUB_ID,title:item.title,contentMarkdown:item.devtoMarkdown,originalArticleURL:item.canonicalUrl,tags:selected,...(item.coverImageUrl?{coverImageOptions:{coverImageURL:item.coverImageUrl}}:{})};const r=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({query:mutation,variables:{input}})});const d=await r.json();if(!r.ok||d.errors)throw Error('Hashnode publish failed: '+JSON.stringify(d.errors||d).slice(0,400));const url=d.data?.publishPost?.post?.url;if(!url)throw Error('Hashnode response missing URL');state.hashnode={status:'published',url,at:new Date().toISOString()};console.log('Published Hashnode: '+url);}
async function bluesky(){if(!process.env.BLUESKY_HANDLE||!process.env.BLUESKY_APP_PASSWORD){console.log('Skipping Bluesky: secret not configured');return;}if(state.bluesky?.status==='published'){console.log('Skipping Bluesky: already syndicated');return;}const sr=await fetch('https://bsky.social/xrpc/com.atproto.server.createSession',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identifier:process.env.BLUESKY_HANDLE,password:process.env.BLUESKY_APP_PASSWORD})});if(!sr.ok)throw Error('Bluesky session HTTP '+sr.status+': '+(await sr.text()).slice(0,250));const session=await sr.json(),text=item.blueskyPost,url=item.canonicalUrl,offset=Buffer.byteLength(text.slice(0,text.indexOf(url)),'utf8'),length=Buffer.byteLength(url,'utf8');const record={$type:'app.bsky.feed.post',text,createdAt:new Date().toISOString(),facets:[{index:{byteStart:offset,byteEnd:offset+length},features:[{$type:'app.bsky.richtext.facet#link',uri:url}]}]};try{const p=await fetch(url);if(p.ok){const html=await p.text();const get=n=>{const re=new RegExp('<meta[^>]+(?:property|name)=[\"]'+n+'[\"][^>]+content=[\"]([^\"]*)','i');return html.match(re)?.[1]||'';};record.embed={$type:'app.bsky.embed.external',external:{uri:url,title:get('og:title')||item.title,description:(get('og:description')||item.summary).slice(0,300)}};}}catch{}const r=await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord',{method:'POST',headers:{Authorization:'Bearer '+session.accessJwt,'Content-Type':'application/json'},body:JSON.stringify({repo:session.did,collection:'app.bsky.feed.post',record})});if(!r.ok)throw Error('Bluesky post HTTP '+r.status+': '+(await r.text()).slice(0,300));const d=await r.json();state.bluesky={status:'published',url:d.uri,at:new Date().toISOString()};console.log('Published Bluesky record: '+d.uri);}

function shortPost() {
  const base = String(item.shortPost || item.summary || item.title).replace(/https?:\/\/\S+/g, '').trim();
  const hash = tags.slice(0, 2).map(tag => '#' + tag).join(' ');
  const suffix = ' ' + item.canonicalUrl + (hash ? ' ' + hash : '');
  return base.slice(0, Math.max(0, 480 - suffix.length)) + suffix;
}
async function mastodon() {
  if (!process.env.MASTODON_INSTANCE || !process.env.MASTODON_ACCESS_TOKEN) {
    state.mastodon = { status: 'skipped', reason: 'credentials_not_configured', at: new Date().toISOString() };
    console.log('Skipping Mastodon: credentials not configured'); return;
  }
  if (state.mastodon?.status === 'published') { console.log('Skipping Mastodon: already syndicated'); return; }
  const instance = process.env.MASTODON_INSTANCE.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const r = await fetch('https://' + instance + '/api/v1/statuses', {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.MASTODON_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: shortPost(), visibility: 'public' })
  });
  if (!r.ok) throw Error('Mastodon HTTP ' + r.status + ': ' + (await r.text()).slice(0, 300));
  const d = await r.json();
  state.mastodon = { status: 'published', url: d.url || d.uri || '', id: d.id, at: new Date().toISOString() };
  console.log('Published Mastodon: ' + (d.url || d.uri || d.id));
}
async function telegram() {
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) {
    state.telegram = { status: 'skipped', reason: 'credentials_not_configured', at: new Date().toISOString() };
    console.log('Skipping Telegram: credentials not configured'); return;
  }
  if (state.telegram?.status === 'published') { console.log('Skipping Telegram: already syndicated'); return; }
  const endpoint = 'https://api.telegram.org/bot' + process.env.TELEGRAM_BOT_TOKEN + '/';
  const captionText = String(item.summary || item.title).trim();
  const caption = captionText.slice(0, Math.max(0, 1023 - item.canonicalUrl.length)) + '\n' + item.canonicalUrl;
  let r = await fetch(endpoint + 'sendPhoto', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, photo: item.coverImageUrl, caption })
  });
  let d = await r.json().catch(() => ({}));
  let mode = 'photo';
  if (!r.ok || !d.ok) {
    r = await fetch(endpoint + 'sendMessage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: caption, disable_web_page_preview: false })
    });
    d = await r.json().catch(() => ({})); mode = 'message';
  }
  if (!r.ok || !d.ok) throw Error('Telegram ' + mode + ' HTTP ' + r.status + ': ' + JSON.stringify(d).slice(0, 300));
  state.telegram = { status: 'published', message_id: d.result?.message_id, mode, at: new Date().toISOString() };
  console.log('Published Telegram channel message (' + mode + ').');
}
async function discord() {
  if (!process.env.DISCORD_WEBHOOK_URL) {
    state.discord = { status: 'skipped', reason: 'webhook_not_configured', at: new Date().toISOString() };
    console.log('Skipping Discord: webhook not configured'); return;
  }
  if (state.discord?.status === 'published') { console.log('Skipping Discord: already syndicated'); return; }
  const r = await fetch(process.env.DISCORD_WEBHOOK_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ embeds: [{ title: item.title, url: item.canonicalUrl, description: String(item.summary || item.title).slice(0, 4000), image: { url: item.coverImageUrl } }] })
  });
  if (!r.ok) throw Error('Discord webhook HTTP ' + r.status + ': ' + (await r.text()).slice(0, 300));
  state.discord = { status: 'published', at: new Date().toISOString() };
  console.log('Published Discord webhook embed.');
}

const broadcasters = [
  ['Dev.to', devto, 'devto'], ['Hashnode', hashnode, 'hashnode'], ['Bluesky', bluesky, 'bluesky'],
  ['Mastodon', mastodon, 'mastodon'], ['Telegram', telegram, 'telegram'], ['Discord', discord, 'discord']
];
for (const [name, fn, key] of broadcasters) {
  try {
    await fn();
    if (!state[key]) state[key] = { status: 'skipped', reason: 'credentials_not_configured', at: new Date().toISOString() };
  } catch (error) {
    state[key] = { status: 'failed', error: String(error.message || error).slice(0, 500), at: new Date().toISOString() };
    console.error(name + ' syndication failed (non-blocking): ' + error.message);
  }
}
await fs.writeFile(logPath, JSON.stringify(log, null, 2) + '\n');
console.log('Distribution log saved for ' + slug);
