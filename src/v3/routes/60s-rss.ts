import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getSixtySecondsRss } from '../services/60s-rss.ts'

const route = createRoute({
  method: 'get',
  path: '/60s/rss',
  tags: ['新闻资讯'],
  summary: '每天 60s 读懂世界 RSS',
  description: '获取最近 7 天的 60s 每日简报 RSS 订阅源。',
  request: { query: CacheQuerySchema },
  responses: {
    200: {
      description: 'RSS 订阅源',
      content: { 'application/xml': { schema: z.string() } },
    },
  },
})

export function register60sRssRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const selfUrl = new URL('/v3/60s/rss', c.req.url).href
    const xml = await getSixtySecondsRss(forceUpdate, selfUrl)

    return c.body(xml, 200, {
      'Content-Type': 'application/xml; charset=utf-8',
    })
  })
}
