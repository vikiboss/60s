import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { getTiebaHot, TiebaItemSchema } from '../services/tieba.ts'

const route = createHotRoute('/tieba', '贴吧热议', '获取百度贴吧热门话题。', TiebaItemSchema, '贴吧热议列表')

export function registerTiebaRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const items = await getTiebaHot(forceUpdate)
    return respondJson(
      c,
      items,
      hotViews('百度贴吧热门话题', (item) => item.scoreText),
    )
  })
}
