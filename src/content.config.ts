import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const works = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/works' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(), // 中文標題
      titleEn: z.string().optional(), // 英文標題
      category: z.enum(['chunlian', 'heartsutra', 'custom']),
      image: image(), // 作品圖（放在 src/assets/works/）
      alt: z.string().optional(), // 圖片說明（給搜尋引擎與視障者）
      script: z.string().optional(), // 書體：楷書、行書、隸書…
      size: z.string().optional(), // 尺寸，例如 35 × 135 cm
      material: z.string().optional(), // 紙材／裝裱
      year: z.number().optional(),
      featured: z.boolean().default(false), // true = 放在首頁精選
      order: z.number().default(0), // 數字越大排越前面
    }),
});

export const collections = { works };
