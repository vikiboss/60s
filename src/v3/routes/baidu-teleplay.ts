import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { getBaiduTeleplay, TeleplayItemSchema } from '../services/baidu-teleplay.ts'

const route = createHotRoute(
  '/baidu-teleplay',
  '百度电视剧榜',
  '获取百度电视剧榜单。',
  TeleplayItemSchema,
  '百度电视剧榜单',
)

export function registerBaiduTeleplayRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const items = await getBaiduTeleplay(forceUpdate)
    return respondJson(
      c,
      items,
      hotViews('百度电视剧榜单', (item) => item.scoreText),
    )
  })
}
