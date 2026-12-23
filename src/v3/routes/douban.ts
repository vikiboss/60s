import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const CACHE_TTL = 60 * 60 * 1000

const CATEGORY_CONFIG = {
  movie: { collection: 'movie_weekly_best', title: '一周口碑电影榜' },
  tv_chinese: { collection: 'tv_chinese_best_weekly', title: '一周口碑国内剧集榜' },
  tv_global: { collection: 'tv_global_best_weekly', title: '一周口碑全球剧集榜' },
  show_chinese: { collection: 'show_chinese_best_weekly', title: '一周口碑国内综艺榜' },
  show_global: { collection: 'show_global_best_weekly', title: '一周口碑全球综艺榜' },
} as const

const DoubanCategorySchema = z.enum(['movie', 'tv_chinese', 'tv_global', 'show_chinese', 'show_global'])

const DoubanWeeklyItemSchema = z.object({
  rank: z.number().int(),
  id: z.string(),
  title: z.string(),
  rating: z.number(),
  ratingCount: z.number().int(),
  goodRate: z.number(),
  trend: z.enum(['up', 'down', 'equal']),
  rankChange: z.number().int(),
  cardSubtitle: z.string(),
  description: z.string(),
  cover: z.string(),
  coverProxy: z.string(),
  url: z.string(),
  tags: z.array(z.string()),
})

const successResponse = (dataSchema: z.ZodType, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: z.object({ data: dataSchema, meta: MetaSchema }),
    },
    'text/plain': { schema: z.string() },
    'text/markdown': { schema: z.string() },
  },
})

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
})

const route = createRoute({
  method: 'get',
  path: '/douban/weekly',
  summary: '豆瓣一周口碑榜',
  description: '获取豆瓣一周口碑电影、剧集或综艺榜单。',
  request: {
    query: CacheQuerySchema.extend({
      type: DoubanCategorySchema.default('movie').openapi({ description: '榜单类型，默认 movie' }),
    }),
  },
  responses: {
    200: successResponse(z.array(DoubanWeeklyItemSchema), '豆瓣一周口碑榜'),
    502: errorResponse('上游服务请求失败'),
  },
})

const TREND_SYMBOL: Record<string, string> = { up: '↑', down: '↓', equal: '-' }

const DOUBAN_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

async function fetchDoubanWeekly(type: z.infer<typeof DoubanCategorySchema>) {
  const { collection } = CATEGORY_CONFIG[type]
  const url = `https://m.douban.com/rexxar/api/v2/subject_collection/${collection}/items?start=0&count=10&items_only=1&for_mobile=1`
  const response = await fetchJson<any>(url, {
    headers: {
      'User-Agent': DOUBAN_UA,
      Referer: 'https://m.douban.com/subject_collection',
    },
  })

  return ((response?.subject_collection_items ?? []) as any[])
    .map((raw) => {
      const trend = raw.trend_up ? 'up' : raw.trend_down ? 'down' : 'equal'
      const cover = String(raw.cover_url ?? '')

      return {
        rank: raw.rank,
        id: String(raw.id ?? ''),
        title: String(raw.title ?? ''),
        rating: raw.rating?.value ?? 0,
        ratingCount: raw.rating?.count ?? 0,
        goodRate: raw.good_rating_stats ?? 0,
        trend,
        rankChange: raw.rank_value_changed ?? 0,
        cardSubtitle: String(raw.card_subtitle ?? ''),
        description: String(raw.description ?? ''),
        cover,
        coverProxy: cover.replace(/https:\/\/img\w*\.doubanio\.com/, 'https://doubanio.viki.moe'),
        url: String(raw.url ?? ''),
        tags: ((raw.tags ?? []) as any[]).map((tag) => tag.name).filter(Boolean),
      } as z.infer<typeof DoubanWeeklyItemSchema>
    })
    .toSorted((a, b) => a.rank - b.rank)
}

export const doubanRouter = new OpenAPIHono<V3Env>()

doubanRouter.openapi(route, async (c) => {
  const { type, forceUpdate } = c.req.valid('query')
  const items = await withCache(`douban:weekly:${type}`, CACHE_TTL, () => fetchDoubanWeekly(type), forceUpdate)
  const title = CATEGORY_CONFIG[type].title

  return respondJson(c, items, {
    text: (value) =>
      `豆瓣${title}\n\n${value
        .map((item) => {
          const trend = item.rankChange
            ? `${TREND_SYMBOL[item.trend]}${Math.abs(item.rankChange)}`
            : TREND_SYMBOL[item.trend]
          const rating = item.rating ? `⭐${item.rating}` : '暂无评分'
          return `${item.rank}. ${item.title} ${rating} ${trend}\n   ${item.cardSubtitle}`
        })
        .join('\n')}\n\n数据来源：豆瓣`,
    markdown: (value) =>
      `# 豆瓣${title}\n\n| 排名 | 名称 | 评分 | 好评率 | 简介 | 趋势 |\n|------|------|------|--------|------|------|\n${value
        .map((item) => {
          const trend = item.rankChange
            ? `${TREND_SYMBOL[item.trend]}${Math.abs(item.rankChange)}`
            : TREND_SYMBOL[item.trend]
          const rating = item.rating ? `⭐${item.rating}` : '暂无'
          return `| ${item.rank} | [${item.title}](${item.url}) | ${rating} (${item.ratingCount}人) | ${item.goodRate}% | ${item.cardSubtitle} | ${trend} |`
        })
        .join('\n')}\n\n*数据来源: 豆瓣*`,
  })
})
