import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { getToutiaoHot, ToutiaoItemSchema } from '../services/toutiao.ts'

const route = createHotRoute('/toutiao', '头条热搜', '获取今日头条实时热搜。', ToutiaoItemSchema, '头条热搜列表')

export function registerToutiaoRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate, limit } = c.req.valid('query')
    const items = (await getToutiaoHot(forceUpdate)).slice(0, limit)
    return respondJson(
      c,
      items,
      hotViews('头条实时热搜', (item) => String(item.hotValue)),
    )
  })
}
