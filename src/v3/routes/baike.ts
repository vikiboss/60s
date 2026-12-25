import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { BaikeItemSchema, BaikeSchema, getBaike } from '../services/baike.ts'

const BaikeQuerySchema = z.object({
  query: z.string().trim().min(1).openapi({ description: '词条名称或关键词' }),
  all: z.stringbool().optional().default(false).openapi({ description: '是否返回全部义项，默认 false' }),
})

const route = createRoute({
  method: 'get',
  path: '/baike',
  tags: ['实用工具'],
  summary: '百度百科词条',
  description: '查询百度百科词条摘要信息；all=1 时直接返回全部义项数组。',
  request: {
    query: BaikeQuerySchema,
  },
  responses: {
    200: successResponse(z.union([BaikeSchema, z.array(BaikeItemSchema)]), '百科词条'),
    404: errorResponse('未找到相关词条'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerBaikeRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { query, all } = c.req.valid('query')
    const data = await getBaike(query, all)

    return respondJson(c, data, {
      text: (value) => {
        if (Array.isArray(value)) {
          return value.map((item, index) => `${index + 1}. ${item.description || item.title} (${item.url})`).join('\n')
        }
        return `${value.title}: ${value.content} (详情: ${value.url})`
      },
    })
  })
}
