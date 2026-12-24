import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { DongchediItemSchema, getDongchediHot } from '../services/dongchedi.ts'

const route = createHotRoute('/dongchedi', '懂车帝热搜', '获取懂车帝实时热搜。', DongchediItemSchema, '懂车帝热搜列表')

export function registerDongchediRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const items = await getDongchediHot(forceUpdate)
    return respondJson(
      c,
      items,
      hotViews('懂车帝热搜', (item) => item.scoreText),
    )
  })
}
