import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'

const CACHE_TTL = 60 * 60 * 1000

const CATEGORY_CONFIG = {
  movie: { collection: 'movie_weekly_best', title: '一周口碑电影榜' },
  tv: { collection: 'tv_chinese_best_weekly', title: '一周口碑国内剧集榜' },
  tv_global: { collection: 'tv_global_best_weekly', title: '一周口碑全球剧集榜' },
  show: { collection: 'show_chinese_best_weekly', title: '一周口碑国内综艺榜' },
  show_global: { collection: 'show_global_best_weekly', title: '一周口碑全球综艺榜' },
} as const

export const DoubanCategorySchema = z.enum(['movie', 'tv', 'tv_global', 'show', 'show_global'])
export type DoubanCategory = z.infer<typeof DoubanCategorySchema>

export const DoubanWeeklyItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  rating: z.number(),
  cardSubtitle: z.string(),
  description: z.string(),
  cover: z.string(),
  url: z.string(),
  tags: z.array(z.string()),
})

const DOUBAN_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

async function fetchDoubanWeekly(type: DoubanCategory) {
  const { collection } = CATEGORY_CONFIG[type]
  const url = `https://m.douban.com/rexxar/api/v2/subject_collection/${collection}/items?start=0&count=10&items_only=1&for_mobile=1`
  const response = await fetchJson<any>(url, {
    headers: {
      'User-Agent': DOUBAN_UA,
      Referer: 'https://m.douban.com/subject_collection',
    },
  })

  return ((response?.subject_collection_items ?? []) as any[])
    .toSorted((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map((raw) => {
      const cover = String(raw.cover_url ?? '')

      return {
        id: String(raw.id ?? ''),
        title: String(raw.title ?? ''),
        rating: raw.rating?.value ?? 0,
        cardSubtitle: String(raw.card_subtitle ?? ''),
        description: String(raw.description ?? ''),
        cover,
        url: String(raw.url ?? ''),
        tags: ((raw.tags ?? []) as any[]).map((tag) => tag.name).filter(Boolean),
      } as z.infer<typeof DoubanWeeklyItemSchema>
    })
}

export function getDoubanWeekly(type: DoubanCategory, forceUpdate = false) {
  return withCache(`douban:weekly:${type}`, CACHE_TTL, () => fetchDoubanWeekly(type), forceUpdate)
}

export function getDoubanWeeklyTitle(type: DoubanCategory) {
  return CATEGORY_CONFIG[type].title
}
