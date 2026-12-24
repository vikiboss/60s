import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { getRednoteHot, RednoteItemSchema } from '../services/rednote.ts'

const route = createHotRoute('/rednote', '小红书热点', '获取小红书实时热点。', RednoteItemSchema, '小红书热点列表')

export function registerRednoteRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const items = await getRednoteHot(forceUpdate)
    return respondJson(
      c,
      items,
      hotViews('小红书实时热点', (item) => item.score),
    )
  })
}
