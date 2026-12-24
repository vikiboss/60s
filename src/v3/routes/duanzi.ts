import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getDuanzi, TextItemSchema } from '../services/duanzi.ts'

const IndexQuerySchema = z.object({
  index: z.coerce.number().int().min(0).optional().openapi({ description: '从 0 开始的条目索引，不传则随机返回' }),
})

const route = createRoute({
  method: 'get',
  path: '/duanzi',
  tags: ['趣味内容'],
  summary: '段子',
  request: { query: IndexQuerySchema },
  responses: {
    200: successResponse(TextItemSchema, '随机或指定段子'),
    404: errorResponse('未找到对应索引'),
  },
})

export function registerDuanziRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { index } = c.req.valid('query')
    const data = getDuanzi(index)

    return respondJson(c, data, {
      text: (value) => value.text,
    })
  })
}
