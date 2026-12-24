import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { FabingSchema, getFabing } from '../services/fabing.ts'

const route = createRoute({
  method: 'get',
  path: '/fabing',
  tags: ['趣味内容'],
  summary: '发病文学',
  description: '随机或按索引获取发病文学。',
  request: {
    query: z.object({
      name: z.string().trim().optional().openapi({ description: '替换文案中的 [name]，默认“主人”' }),
      id: z.coerce.number().int().min(0).optional().openapi({ description: '条目索引，不传则随机' }),
    }),
  },
  responses: {
    200: successResponse(FabingSchema, '发病文学'),
    404: errorResponse('未找到对应条目'),
  },
})

export function registerFabingRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { name, id } = c.req.valid('query')
    const data = getFabing(name, id)

    return respondJson(c, data, {
      text: (value) => value.saying,
    })
  })
}
