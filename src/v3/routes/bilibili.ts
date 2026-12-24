import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { BiliItemSchema, getBilibiliHot } from '../services/bilibili.ts'

const route = createHotRoute('/bilibili', 'B站热搜', '获取 B 站实时热搜。', BiliItemSchema, 'B站热搜列表')

export function registerBilibiliRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const items = await getBilibiliHot(forceUpdate)
    return respondJson(c, items, hotViews('B站实时热搜'))
  })
}
