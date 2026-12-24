import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { BaiduHotItemSchema, getBaiduHot } from '../services/baidu.ts'

const route = createHotRoute('/baidu', '百度热搜', '获取百度实时热搜。', BaiduHotItemSchema, '百度热搜列表')

export function registerBaiduRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const items = await getBaiduHot(forceUpdate)
    return respondJson(
      c,
      items,
      hotViews('百度实时热搜', (item) => item.scoreText),
    )
  })
}
