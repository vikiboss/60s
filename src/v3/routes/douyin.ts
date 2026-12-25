import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { DouyinItemSchema, getDouyinHot } from '../services/douyin.ts'

const route = createHotRoute('/douyin', '抖音热搜', '获取抖音实时热搜。', DouyinItemSchema, '抖音热搜列表')

export function registerDouyinRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate, limit } = c.req.valid('query')
    const items = (await getDouyinHot(forceUpdate)).slice(0, limit)
    return respondJson(
      c,
      items,
      hotViews('抖音实时热搜', (item) => String(item.hotValue)),
    )
  })
}
