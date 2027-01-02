import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
const guides = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/guides' }),
  schema: z.object({
    title: z.string(), description: z.string(), pubDate: z.coerce.date(),
    category: z.string().default('AI Guides'), keyword: z.string().optional(),
    author: z.string().default('TechFind360 Editorial'), draft: z.boolean().default(false),
    updatedDate: z.coerce.date().optional(), heroImage: z.string().optional(), coverImage: z.string().optional(), coverAlt: z.string().optional(), coverCaption: z.string().optional(), proofImage: z.string().optional(), insightImage: z.string().optional(), workflowImage: z.string().optional(), pinterestImage: z.string().optional(), photoCredit: z.string().optional(), photoCreditUrl: z.string().optional(), photoLicenseUrl: z.string().optional(), visualCount: z.number().int().min(0).max(4).optional()
  })
});
export const collections = { guides };