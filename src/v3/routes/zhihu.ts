import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { getZhihuHot, ZhihuItemSchema } from '../services/zhihu.ts'

const route = createHotRoute('/zhihu', '知乎热榜', '获取知乎实时热榜。', ZhihuItemSchema, '知乎热榜列表')

export function registerZhihuRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate, limit } = c.req.valid('query')
    const items = (await getZhihuHot(forceUpdate)).slice(0, limit)
    return respondJson(
      c,
      items,
      hotViews('知乎实时热榜', (item) => item.heatText),
    )
  })
}
