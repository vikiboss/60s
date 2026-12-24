import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import {
  DoubanCategorySchema,
  DoubanWeeklyItemSchema,
  getDoubanWeekly,
  getDoubanWeeklyTitle,
} from '../services/douban-weekly.ts'

const route = createRoute({
  method: 'get',
  path: '/douban-weekly',
  tags: ['热搜榜单'],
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

export function registerDoubanWeeklyRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { type, forceUpdate } = c.req.valid('query')
    const items = await getDoubanWeekly(type, forceUpdate)
    const title = getDoubanWeeklyTitle(type)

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
    })
  })
}
