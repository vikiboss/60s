import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getLuck, LuckSchema } from '../services/luck.ts'

const route = createRoute({
  method: 'get',
  path: '/luck',
  tags: ['趣味内容'],
  summary: '今日运势',
  request: {
    query: z.object({
      index: z.coerce.number().int().min(0).optional().openapi({ description: '从 0 开始的条目索引，不传则随机返回' }),
    }),
  },
  responses: {
    200: successResponse(LuckSchema, '随机或指定运势'),
    404: errorResponse('未找到对应索引'),
  },
})

export function registerLuckRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { index } = c.req.valid('query')
    const data = getLuck(index)

    return respondJson(c, data, {
      text: (value) => `${value.title}: ${value.tip}`,
    })
  })
}
