import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
const guides = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/guides' }),
  schema: z.object({
    title: z.string(), description: z.string(), pubDate: z.coerce.date(),
    category: z.string().default('AI Guides'), keyword: z.string().optional(),
    author: z.string().default('TechFind360 Editorial'), draft: z.boolean().default(false),
    updatedDate: z.coerce.date().optional(), heroImage: z.string().optional()
  })
});
export const collections = { guides };