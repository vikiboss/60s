import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getITRank, ITRankSchema } from '../services/it-rank.ts'

const route = createRoute({
  method: 'get',
  path: '/it-rank',
  tags: ['热搜榜单'],
  summary: 'IT 之家排行榜',
  description: '获取 IT 之家日榜、周榜或月榜。',
  request: {
    query: CacheQuerySchema.extend({
      type: z.enum(['day', 'week', 'month']).default('day').openapi({ description: '榜单类型，默认 day' }),
    }),
  },
  responses: {
    200: successResponse(ITRankSchema, 'IT 之家排行榜'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerItRankRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { type, forceUpdate } = c.req.valid('query')
    const data = await getITRank(type, forceUpdate)

    return respondJson(c, data, {
      text: (value) =>
        `IT 之家${value.label}\n\n${value.items.map((item) => `${item.rank}. ${item.title}`).join('\n')}`,
    })
  })
}
