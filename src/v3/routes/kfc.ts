import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getKfc, KfcSchema } from '../services/kfc.ts'

const route = createRoute({
  method: 'get',
  path: '/kfc',
  tags: ['趣味内容'],
  summary: '疯狂星期四文案',
  description: '随机或按索引获取疯狂星期四文案。',
  request: {
    query: z.object({
      index: z.coerce.number().int().min(0).optional().openapi({ description: '条目索引，不传则随机' }),
    }),
  },
  responses: {
    200: successResponse(KfcSchema, '疯狂星期四文案'),
    404: errorResponse('未找到对应条目'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerKfcRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { index } = c.req.valid('query')
    const data = await getKfc(index)

    return respondJson(c, data, {
      text: (value) => value.kfc,
    })
  })
}
