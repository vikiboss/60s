import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { hotViews } from '../lib/hot-route.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { respondJson } from '../lib/respond.ts'
import { HotQuerySchema } from '../schemas/common.ts'
import { BaiduBoardSchema, BaiduItemSchema, getBaiduHot } from '../services/baidu.ts'

const BaiduQuerySchema = HotQuerySchema.extend({
  type: BaiduBoardSchema.default('hot').openapi({
    description: '榜单类型：hot 实时热搜（默认），tv 电视剧榜',
  }),
})

const route = createRoute({
  method: 'get',
  path: '/baidu',
  tags: ['热搜榜单'],
  summary: '百度热搜',
  description: '获取百度实时热搜或电视剧榜单。',
  request: { query: BaiduQuerySchema },
  responses: {
    200: successResponse(z.array(BaiduItemSchema), '百度热搜榜单'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerBaiduRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { type, limit, forceUpdate } = c.req.valid('query')
    const items = (await getBaiduHot(type, forceUpdate)).slice(0, limit)
    return respondJson(c, items, hotViews(type === 'tv' ? '百度电视剧榜单' : '百度实时热搜'))
  })
}
