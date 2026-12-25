import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getOlympicsMedals, MedalsSchema } from '../services/olympics-medals.ts'

const route = createRoute({
  method: 'get',
  path: '/olympics-medals',
  tags: ['生活服务'],
  summary: '奥运会奖牌榜',
  description: '获取当前或指定届奥运会的奖牌榜。',
  request: {
    query: CacheQuerySchema.extend({
      event: z
        .string()
        .trim()
        .optional()
        .openapi({ description: '奥运赛事 ID（如 milano-cortina-2026），默认当前赛事' }),
    }),
  },
  responses: {
    200: successResponse(MedalsSchema, '奥运会奖牌榜'),
    404: errorResponse('赛事数据不存在'),
    502: errorResponse('奖牌榜获取失败'),
  },
})

export function registerOlympicsMedalsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { event, forceUpdate } = c.req.valid('query')
    const data = await getOlympicsMedals(event, forceUpdate)

    return respondJson(c, data, {
      text: (value) =>
        `${value.name}\n更新时间: ${value.updated}\n\n${value.list
          .map(
            (item) => `${item.rank}. ${item.country} 金${item.gold} 银${item.silver} 铜${item.bronze} 共 ${item.total}`,
          )
          .join('\n')}`,
    })
  })
}
