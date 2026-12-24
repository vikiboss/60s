import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getHackerNews, HACKER_LABELS, HackerNewsItemSchema } from '../services/hacker-news.ts'

const route = createRoute({
  method: 'get',
  path: '/hacker-news',
  tags: ['新闻资讯'],
  summary: 'Hacker News',
  description: '获取 Hacker News 热门、最新或最佳文章。',
  request: {
    query: CacheQuerySchema.extend({
      type: z.enum(['top', 'new', 'best']).default('top').openapi({ description: '文章类型，默认 top' }),
      limit: z.coerce.number().int().min(1).max(35).default(10).openapi({ description: '返回条数，1-35，默认 10' }),
    }),
  },
  responses: {
    200: successResponse(z.array(HackerNewsItemSchema), 'Hacker News 文章列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerHackerNewsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { type, limit, forceUpdate } = c.req.valid('query')
    const data = await getHackerNews(type, limit, forceUpdate)
    const label = HACKER_LABELS[type]

    return respondJson(c, data, {
      text: (value) =>
        `Hacker News（${label}）\n\n${value
          .map((item) => `${item.title}\n${item.score} points by ${item.author}\n${item.url}\n${item.created}`)
          .join('\n\n')}`,
    })
  })
}
