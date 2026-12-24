import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getDadJoke, TextItemSchema } from '../services/dad-joke.ts'

const IndexQuerySchema = z.object({
  index: z.coerce.number().int().min(0).optional().openapi({ description: '从 0 开始的条目索引，不传则随机返回' }),
})

const route = createRoute({
  method: 'get',
  path: '/dad-joke',
  tags: ['趣味内容'],
  summary: '冷笑话',
  request: { query: IndexQuerySchema },
  responses: {
    200: successResponse(TextItemSchema, '随机或指定冷笑话'),
    404: errorResponse('未找到对应索引'),
  },
})

export function registerDadJokeRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { index } = c.req.valid('query')
    const data = getDadJoke(index)

    return respondJson(c, data, {
      text: (value) => value.text,
    })
  })
}
