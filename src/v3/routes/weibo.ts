import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { getWeiboHot, WeiboItemSchema } from '../services/weibo.ts'

const route = createHotRoute('/weibo', '微博热搜', '获取微博实时热搜榜。', WeiboItemSchema, '微博热搜列表')

export function registerWeiboRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate, limit } = c.req.valid('query')
    const items = (await getWeiboHot(forceUpdate)).slice(0, limit)
    return respondJson(
      c,
      items,
      hotViews('微博实时热搜', (item) => String(item.hotValue)),
    )
  })
}
