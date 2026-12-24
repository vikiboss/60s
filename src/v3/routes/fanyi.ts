import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getTranslate, TranslateSchema } from '../services/fanyi.ts'

const route = createRoute({
  method: 'get',
  path: '/fanyi',
  tags: ['实用工具'],
  summary: '文本翻译',
  description: '使用有道翻译接口翻译文本。',
  request: {
    query: z.object({
      text: z.string().trim().min(1).openapi({ description: '待翻译文本' }),
      from: z.string().trim().optional().default('auto').openapi({ description: '源语言代码，默认 auto' }),
      to: z.string().trim().optional().default('auto').openapi({ description: '目标语言代码，默认 auto' }),
    }),
  },
  responses: {
    200: successResponse(TranslateSchema, '翻译结果'),
    400: errorResponse('不支持的语言类型'),
    502: errorResponse('翻译服务请求失败'),
  },
})

export function registerFanyiRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { text, from, to } = c.req.valid('query')
    const data = await getTranslate(text, from, to)

    return respondJson(c, data, {
      text: (value) => value.target.text,
    })
  })
}
