import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getAwesomeJsQuestion, QuestionSchema } from '../services/awesome-js.ts'

const route = createRoute({
  method: 'get',
  path: '/awesome-js',
  tags: ['趣味内容'],
  summary: 'JavaScript 面试题',
  request: {
    query: z.object({
      id: z
        .string()
        .regex(/^[1-9]\d*$/, '题目 ID 需为正整数')
        .optional()
        .openapi({ description: '题目 ID，不传则随机返回' }),
    }),
  },
  responses: {
    200: successResponse(QuestionSchema, '随机或指定题目'),
    404: errorResponse('未找到对应题目'),
  },
})

export function registerAwesomeJsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { id } = c.req.valid('query')
    const item = getAwesomeJsQuestion(id)

    return respondJson(c, item, {
      text: (value) => {
        const code = value.code ? `\n\n代码:\n${value.code}` : ''
        const options = value.options.map((option) => option).join('\n')
        return `${value.question}${code}\n\n选项:\n${options}\n\n答案: ${value.answer}\n\n解释: ${value.explanation}`
      },
    })
  })
}
