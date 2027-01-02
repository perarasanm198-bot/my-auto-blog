import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

const ROOT = process.cwd();
const EMAIL = 'techfind360.team@gmail.com';
const SITE = 'https://techfind360.pages.dev';
const queuePath = path.join(ROOT, 'src/data/topic-queue.json');
const pitchesDir = path.join(ROOT, 'exports/pitches');
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.log('GEMINI_API_KEY is not configured; startup scout safely skipped.');
  process.exit(0);
}

const ai = new GoogleGenAI({ apiKey });
const queue = JSON.parse(await fs.readFile(queuePath, 'utf8'));
await fs.mkdir(pitchesDir, { recursive: true });

const existingSlugs = new Set(queue.map(item => String(item.slug || '').toLowerCase()));
const slugify = value => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
const clean = value => String(value || '').trim();
const safeUrl = value => {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; }
};
const jsonFrom = text => {
  const value = String(text || '').replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '').trim();
  const first = value.indexOf('{'), last = value.lastIndexOf('}');
  return JSON.parse(first >= 0 && last > first ? value.slice(first, last + 1) : value);
};
const pctCycle = ['comparison','comparison','explainer','comparison','checklist','explainer','comparison','explainer','checklist','comparison','comparison','explainer','comparison','checklist','explainer','comparison','explainer','comparison','checklist','comparison'];
const scoutItems = queue.filter(item => item.scoutGenerated);

const prompt = `Act as a careful B2B SaaS market researcher for TechFind360, an independent AI tools and automation publication. Use Google Search grounding to identify 3 real, currently operating, newly launched or rising smaller SaaS / AI workflow startups with a plausible low-competition editorial angle. Prioritise MCP servers, AI agents with human-in-the-loop approvals, Gumloop-like visual AI workflows, Lindy-like assistants, vertical SMB workflows, and credible alternatives for products that have shut down (verify shutdown before claiming it). Avoid major household-name incumbents unless comparing them with smaller entrants.

For EACH candidate, verify its official product website and search for a public affiliate/partner program. Check official pages or credible program platforms such as PartnerStack, Rewardful, Tolt, FirstPromoter, and /affiliates. Never infer a program exists. If no official program is found, set partnerProgramStatus to "No public program found; founder outreach suggested". Include source URLs as evidence. Do not invent launch dates, funding, features, pricing or founder names. Return JSON only:
{"startups":[{"name":"...","slug":"...","website":"https://...","summary":"...","whyNow":"...","partnerProgramStatus":"...","partnerProgramUrl":"https://... or empty","evidenceUrls":["https://..."],"outreachAngle":"...","topicTitle":"...","topicKeyword":"..."}]}
Return exactly 3 candidates. Each website and evidence URL must be a real HTTPS URL supported by search results.`;

const verifiedFallbackCandidates = [
  {
    name: 'Preloop',
    slug: 'preloop',
    website: 'https://preloop.ai/',
    summary: 'An open-source, self-hostable control plane for AI agents with MCP tool policies, human approvals, spend limits and audit trails.',
    whyNow: 'Human-in-the-loop controls are becoming important as teams connect more autonomous agents to business tools.',
    partnerProgramStatus: 'No public affiliate or partner programme was verified during this check; founder outreach suggested.',
    partnerProgramUrl: '',
    evidenceUrls: ['https://preloop.ai/', 'https://www.producthunt.com/products/preloop'],
    outreachAngle: 'A hands-on review of MCP governance, approval workflows, self-hosting effort and the boundary between the free open-source core and hosted plans.',
    topicTitle: 'Preloop Review: Human Approval and Governance for MCP Agents',
    topicKeyword: 'Preloop AI agent governance MCP review'
  },
  {
    name: 'Scispot MCP',
    slug: 'scispot-mcp',
    website: 'https://scispot.com/',
    summary: 'A governed life-sciences data platform introducing an MCP server so AI assistants can work with lab data under controlled workflows.',
    whyNow: 'A vertical MCP use case offers a concrete way to explain how agent tooling reaches regulated specialist workflows.',
    partnerProgramStatus: 'No public affiliate or partner programme was verified during this check; founder outreach suggested.',
    partnerProgramUrl: '',
    evidenceUrls: ['https://scispot.com/', 'https://www.ycombinator.com/launches/QX5-scispot-mcp-run-claude-inside-your-governed-lifescience-lab-data'],
    outreachAngle: 'An explainer and product review on what an MCP server changes for lab teams, including permissions, governance and practical limits.',
    topicTitle: 'Scispot MCP Server: What It Means for Governed Lab Data',
    topicKeyword: 'Scispot MCP server governed life science lab data'
  },
  {
    name: 'Aide',
    slug: 'aide-ai',
    website: 'https://aide.app/',
    summary: 'An AI customer-service platform with agents that work across support channels and customer-service systems, with controls and testing before deployment.',
    whyNow: 'Small ecommerce and SaaS support teams need to compare AI resolution, approval controls, integrations and recurring costs.',
    partnerProgramStatus: 'Official agency and affiliate programme listed on the vendor website.',
    partnerProgramUrl: 'https://aide.app/partners/agencies',
    evidenceUrls: ['https://aide.app/', 'https://aide.app/partners/agencies'],
    outreachAngle: 'A balanced customer-support AI review for small teams, including integrations, pricing, agent controls and the published partner terms.',
    topicTitle: 'Aide AI Review: Customer Support Agents, Pricing and Partner Programme',
    topicKeyword: 'Aide AI customer support agents review partner programme'
  }
];

let candidates = [];
try {
  const result = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      temperature: 0.35,
      responseMimeType: 'application/json',
      tools: [{ googleSearch: {} }]
    }
  });
  const data = jsonFrom(result.text);
  candidates = Array.isArray(data.startups) ? data.startups : [];
} catch (error) {
  const status = Number(error?.status || error?.code || 0);
  const message = String(error?.message || error);
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(message)) {
    console.warn('Gemini quota is currently exhausted. Using the small, source-linked fallback shortlist; new discoveries will resume when Gemini quota is available.');
    candidates = verifiedFallbackCandidates;
  } else {
    throw error;
  }
}
let added = 0;
for (const item of candidates) {
  const website = safeUrl(item.website);
  const slug = slugify(item.slug || item.name);
  if (!website || !slug || !clean(item.name) || existingSlugs.has(slug)) continue;
  const evidence = (Array.isArray(item.evidenceUrls) ? item.evidenceUrls : []).map(safeUrl).filter(Boolean).slice(0, 5);
  if (!evidence.length) continue;
  const partnerUrl = safeUrl(item.partnerProgramUrl);
  const partnerStatus = clean(item.partnerProgramStatus) || 'No public program found; founder outreach suggested';
  const subject = `TechFind360 editorial review / partnership — ${clean(item.name)}`;
  const body = [
    'Hello,',
    '',
    `I’m reaching out from TechFind360 ( ${SITE} ), an independent publication covering practical AI tools and automation for freelancers and small businesses.`,
    '',
    `We came across ${clean(item.name)} and are exploring a practical, balanced feature on ${clean(item.summary)}. Our angle would focus on the real workflow, setup effort, pricing transparency, limitations and who the product is best suited to — not a promotional puff piece.`,
    '',
    'If this is of interest, could you share the best public product documentation, current pricing and whether you have an official affiliate or editorial partnership programme? We are happy to review the product on its merits; any commercial relationship would be disclosed and would not determine our conclusions.',
    '',
    'Thanks for your time,',
    'TechFind360 Editorial Team',
    EMAIL
  ].join('\n');
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const pitch = `# Partnership / editorial review enquiry: ${clean(item.name)}

**Status:** Draft only — review, personalise and send manually if appropriate. No email has been sent.

**Product:** [${clean(item.name)}](${website})

**Why it may interest readers:** ${clean(item.summary)}

**Editorial angle:** ${clean(item.outreachAngle || item.whyNow || 'A practical, balanced review of setup, workflow fit, pricing and limitations.')}

**Partner programme check:** ${partnerStatus}
${partnerUrl ? `\n**Official partner page:** ${partnerUrl}\n` : ''}

**Research sources:**
${evidence.map(url => `- ${url}`).join('\n')}

## Human-reviewed pitch

Hello,

I’m reaching out from TechFind360 ([${SITE}](${SITE})), an independent publication covering practical AI tools and automation for freelancers and small businesses.

We came across [${clean(item.name)}](${website}) and are exploring a practical, balanced feature on ${clean(item.summary)}. Our angle would focus on the real workflow, setup effort, pricing transparency, limitations and who the product is best suited to — not a promotional puff piece.

If this is of interest, could you share the best public product documentation, current pricing and whether you have an official affiliate or editorial partnership programme? We are happy to review the product on its merits; any commercial relationship would be disclosed and would not determine our conclusions.

Thanks for your time,

**TechFind360 Editorial Team**  
[${EMAIL}](mailto:${EMAIL})

[Open a prefilled email draft](${mailto})

---
*This is a human-review draft. TechFind360 automation never sends outreach email.*`;
  await fs.writeFile(path.join(pitchesDir, `${slug}.md`), pitch + '\n', 'utf8');

  const type = pctCycle[(scoutItems.length + added) % pctCycle.length];
  const title = clean(item.topicTitle) || `Is ${clean(item.name)} worth using? A practical workflow review`;
  const topicSlug = slugify(title);
  if (!existingSlugs.has(topicSlug)) {
    queue.push({
      slug: topicSlug,
      keyword: clean(item.topicKeyword) || title,
      titleIdea: title,
      intent: type === 'comparison' ? 'comparison' : type === 'checklist' ? 'tutorial' : 'explainer',
      category: type === 'comparison' ? 'Comparisons' : type === 'checklist' ? 'Workflow Checklists' : 'AI Guides',
      monetizationAngle: type === 'comparison' ? 'SaaS comparison and recurring affiliate potential' : type === 'checklist' ? 'workflow checklist and email capture' : 'low-competition search traffic and AdSense',
      scoutGenerated: true,
      scoutMix: type,
      startupSlug: slug,
      status: 'queued',
      discoveredAt: new Date().toISOString()
    });
    existingSlugs.add(topicSlug);
  }
  existingSlugs.add(slug);
  added++;
}
await fs.writeFile(queuePath, JSON.stringify(queue, null, 2) + '\n', 'utf8');
console.log(`Startup scout finished. Created ${added} reviewed pitch draft(s); no emails were sent. Queue now has ${queue.length} topics.`);
if (!added) console.log('No sufficiently verified unique startup candidates were found; no pitch drafts were created.');
