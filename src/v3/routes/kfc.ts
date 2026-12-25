import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { TextItemSchema } from '../schemas/common.ts'
import { getKfc } from '../services/kfc.ts'

const route = createRoute({
  method: 'get',
  path: '/kfc',
  tags: ['趣味内容'],
  summary: '疯狂星期四文案',
  description: '随机或按 ID 获取疯狂星期四文案。',
  request: {
    query: z.object({
      id: z
        .string()
        .regex(/^(0|[1-9]\d*)$/, '条目 ID 需为非负整数')
        .optional()
        .openapi({ description: '条目 ID，不传则随机' }),
    }),
  },
  responses: {
    200: successResponse(TextItemSchema, '疯狂星期四文案'),
    404: errorResponse('未找到对应条目'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerKfcRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { id } = c.req.valid('query')
    const data = await getKfc(id)

    return respondJson(c, data, {
      text: (value) => value.text,
    })
  })
}
