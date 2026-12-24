import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { BingDailySchema, getBingDaily } from '../services/bing-daily.ts'

const route = createRoute({
  method: 'get',
  path: '/bing-daily',
  summary: '必应每日壁纸',
  description: '获取必应每日壁纸图片及说明。',
  request: { query: CacheQuerySchema },
  responses: {
    200: successResponse(BingDailySchema, '必应每日壁纸'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerBingDailyRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const data = await getBingDaily(forceUpdate)

    return respondJson(c, data, {
      text: (value) => value.cover,
    })
  })
}
