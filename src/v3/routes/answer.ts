import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { AnswerSchema, getAnswer } from '../services/answer.ts'

const route = createRoute({
  method: 'get',
  path: '/answer',
  tags: ['趣味内容'],
  summary: '答案之书',
  request: {
    query: z.object({
      id: z.string().optional().openapi({ description: '答案 ID，不传则随机返回' }),
    }),
  },
  responses: {
    200: successResponse(AnswerSchema, '答案'),
    404: errorResponse('未找到对应答案'),
  },
})

export function registerAnswerRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { id } = c.req.valid('query')
    const data = getAnswer(id)

    return respondJson(c, data, {
      text: (value) => value.answer,
    })
  })
}
