import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { BaikeSchema, getBaike } from '../services/baike.ts'

const route = createRoute({
  method: 'get',
  path: '/baike',
  tags: ['实用工具'],
  summary: '百度百科词条',
  description: '查询百度百科词条摘要信息。',
  request: {
    query: z.object({
      word: z.string().trim().min(1).openapi({ description: '词条名称' }),
    }),
  },
  responses: {
    200: successResponse(BaikeSchema, '百科词条'),
    404: errorResponse('未找到相关词条'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerBaikeRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { word } = c.req.valid('query')
    const data = await getBaike(word)

    return respondJson(c, data, {
      text: (value) => `${value.title}: ${value.content} (详情: ${value.url})`,
    })
  })
}
