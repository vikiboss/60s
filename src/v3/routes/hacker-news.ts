import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { respondJson } from '../lib/respond.ts'
import { HotQuerySchema } from '../schemas/common.ts'
import { getHackerNews, HACKER_LABELS, HackerNewsItemSchema, type HackerNewsType } from '../services/hacker-news.ts'

const endpoints: Array<{ type: HackerNewsType; path: string }> = [
  { type: 'top', path: '/hacker-news/top' },
  { type: 'new', path: '/hacker-news/new' },
  { type: 'best', path: '/hacker-news/best' },
]

const routes = endpoints.map((item) => {
  const label = HACKER_LABELS[item.type]
  return {
    ...item,
    label,
    route: createRoute({
      method: 'get',
      path: item.path,
      tags: ['新闻资讯'],
      summary: `Hacker News ${label}`,
      description: `获取 Hacker News ${label}。`,
      request: { query: HotQuerySchema },
      responses: {
        200: successResponse(z.array(HackerNewsItemSchema), 'Hacker News 文章列表'),
        502: errorResponse('上游服务请求失败'),
      },
    }),
  }
})

export function registerHackerNewsRoute(app: OpenAPIHono<V3Env>) {
  for (const { type, label, route } of routes) {
    app.openapi(route, async (c) => {
      const { limit, forceUpdate } = c.req.valid('query')
      const data = await getHackerNews(type, limit, forceUpdate)

      return respondJson(c, data, {
        text: (value) =>
          `Hacker News（${label}）\n\n${value
            .map((item) => `${item.title}\n${item.score} points by ${item.author}\n${item.url}\n${item.created}`)
            .join('\n\n')}`,
      })
    })
  }
}
