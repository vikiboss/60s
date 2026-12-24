import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getOgInfo, OgSchema } from '../services/og.ts'

const route = createRoute({
  method: 'get',
  path: '/og',
  tags: ['实用工具'],
  summary: 'Open Graph 信息解析',
  description: '解析目标网页的标题、描述和预览图。',
  request: {
    query: z.object({
      url: z.string().trim().min(1).openapi({ description: '目标网页 URL' }),
    }),
  },
  responses: {
    200: successResponse(OgSchema, 'Open Graph 信息'),
    400: errorResponse('URL 无效或不支持'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerOgRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { url } = c.req.valid('query')
    const data = await getOgInfo(url)

    return respondJson(c, data, {
      text: (value) => `标题: ${value.title}\n描述: ${value.description}`,
    })
  })
}
