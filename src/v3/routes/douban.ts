import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { HotQuerySchema } from '../schemas/common.ts'
import {
  DoubanCategorySchema,
  DoubanWeeklyItemSchema,
  getDoubanWeekly,
  getDoubanWeeklyTitle,
} from '../services/douban.ts'

const DoubanQuerySchema = HotQuerySchema.extend({
  type: DoubanCategorySchema.default('movie').openapi({
    description: '榜单类型：movie 电影（默认），tv 国内剧集，tv_global 全球剧集，show 国内综艺，show_global 全球综艺',
  }),
})

const route = createRoute({
  method: 'get',
  path: '/douban',
  tags: ['热搜榜单'],
  summary: '豆瓣一周口碑榜',
  description: '获取豆瓣一周口碑电影、剧集或综艺榜单。',
  request: { query: DoubanQuerySchema },
  responses: {
    200: successResponse(z.array(DoubanWeeklyItemSchema), '豆瓣一周口碑榜'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerDoubanRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { type, limit, forceUpdate } = c.req.valid('query')
    const items = (await getDoubanWeekly(type, forceUpdate)).slice(0, limit)
    const title = getDoubanWeeklyTitle(type)

    return respondJson(c, items, {
      text: (value) =>
        `豆瓣${title}\n\n${value
          .map((item, index) => {
            const rating = item.rating ? `⭐${item.rating}` : '暂无评分'
            return `${index + 1}. ${item.title} ${rating}\n   ${item.cardSubtitle}`
          })
          .join('\n')}\n\n数据来源：豆瓣`,
    })
  })
}
