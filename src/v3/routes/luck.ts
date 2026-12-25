import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { TextItemSchema } from '../schemas/common.ts'
import { getLuck } from '../services/luck.ts'

const route = createRoute({
  method: 'get',
  path: '/luck',
  tags: ['趣味内容'],
  summary: '今日运势',
  request: {
    query: z.object({
      id: z
        .string()
        .regex(/^(0|[1-9]\d*)$/, '条目 ID 需为非负整数')
        .optional()
        .openapi({ description: '条目 ID，不传则随机返回' }),
    }),
  },
  responses: {
    200: successResponse(TextItemSchema, '随机或指定运势'),
    404: errorResponse('未找到对应条目'),
  },
})

export function registerLuckRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { id } = c.req.valid('query')
    const data = getLuck(id)

    return respondJson(c, data, {
      text: (value) => value.text,
    })
  })
}
