import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getITNews, ITNewsItemSchema } from '../services/it-news.ts'

const route = createRoute({
  method: 'get',
  path: '/it-news',
  tags: ['新闻资讯'],
  summary: 'IT 资讯',
  description: '获取 IT 之家最新资讯。',
  request: {
    query: CacheQuerySchema.extend({
      limit: z.coerce.number().int().min(1).max(50).default(20).openapi({ description: '返回条数，1-50，默认 20' }),
    }),
  },
  responses: {
    200: successResponse(z.array(ITNewsItemSchema), 'IT 资讯列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerItNewsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { limit, forceUpdate } = c.req.valid('query')
    const data = await getITNews(limit, forceUpdate)

    return respondJson(c, data, {
      text: (value) => `实时 IT 资讯\n\n${value.map((item, index) => `${index + 1}. ${item.title}`).join('\n')}`,
    })
  })
}
