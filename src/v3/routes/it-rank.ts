import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { HotQuerySchema } from '../schemas/common.ts'
import { getITRank, IT_RANK_LABELS, ITRankItemSchema, type ITRankPeriod } from '../services/it-rank.ts'

const RANK_ENDPOINTS: Array<{ period: ITRankPeriod; path: string; summary: string }> = [
  { period: 'day', path: '/it-rank/day', summary: 'IT 之家日榜' },
  { period: 'week', path: '/it-rank/week', summary: 'IT 之家周榜' },
  { period: 'month', path: '/it-rank/month', summary: 'IT 之家月榜' },
]

const routes = RANK_ENDPOINTS.map((item) => ({
  ...item,
  route: createRoute({
    method: 'get',
    path: item.path,
    tags: ['热搜榜单'],
    summary: item.summary,
    description: `获取 IT 之家${IT_RANK_LABELS[item.period]}。`,
    request: { query: HotQuerySchema },
    responses: {
      200: successResponse(z.array(ITRankItemSchema), item.summary),
      502: errorResponse('上游服务请求失败'),
    },
  }),
}))

export function registerItRankRoute(app: OpenAPIHono<V3Env>) {
  for (const { period, route } of routes) {
    app.openapi(route, async (c) => {
      const { limit, forceUpdate } = c.req.valid('query')
      const data = await getITRank(period, forceUpdate)

      return respondJson(c, data.slice(0, limit), {
        text: (value) =>
          `IT 之家${IT_RANK_LABELS[period]}\n\n${value.map((item, index) => `${index + 1}. ${item.title}`).join('\n')}`,
      })
    })
  }
}
