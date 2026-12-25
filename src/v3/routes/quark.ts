import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { getQuarkHot, QuarkItemSchema } from '../services/quark.ts'

const route = createHotRoute('/quark', '夸克热点', '获取夸克热点文章。', QuarkItemSchema, '夸克热点列表')

export function registerQuarkRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate, limit } = c.req.valid('query')
    const items = (await getQuarkHot(forceUpdate)).slice(0, limit)
    return respondJson(
      c,
      items,
      hotViews('夸克热点', (item) => item.source),
    )
  })
}
