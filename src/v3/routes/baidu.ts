import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute, hotViews } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import { type BaiduBoard, BaiduItemSchema, getBaiduBoard } from '../services/baidu.ts'

const boards: Array<{ type: BaiduBoard; path: string; title: string }> = [
  { type: 'hot', path: '/baidu/hot', title: '百度实时热搜' },
  { type: 'tv', path: '/baidu/tv', title: '百度电视剧榜' },
]

const routes = boards.map((item) => ({
  ...item,
  route: createHotRoute(item.path, item.title, `获取${item.title}。`, BaiduItemSchema, `${item.title}列表`),
}))

export function registerBaiduRoute(app: OpenAPIHono<V3Env>) {
  for (const { type, title, route } of routes) {
    app.openapi(route, async (c) => {
      const { limit, forceUpdate } = c.req.valid('query')
      const items = (await getBaiduBoard(type, forceUpdate)).slice(0, limit)
      return respondJson(c, items, hotViews(title))
    })
  }
}
