import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getOlympicsMedals, MedalsSchema } from '../services/olympics.ts'

const route = createRoute({
  method: 'get',
  path: '/olympics',
  tags: ['生活服务'],
  summary: '奥运会奖牌榜',
  description:
    '获取指定届奥运会的奖牌榜列表；不传 event 默认当前最新赛事，传 forceUpdate=1 可强制刷新。赛事 ID 可参考 /v3/static/olympics-events。',
  request: {
    query: CacheQuerySchema.extend({
      event: z
        .string()
        .trim()
        .optional()
        .openapi({ description: '赛事 ID（如 milano-cortina-2026），默认当前最新赛事' }),
    }),
  },
  responses: {
    200: successResponse(MedalsSchema, '奥运会奖牌榜'),
    404: errorResponse('赛事不存在或暂无奖牌数据'),
    502: errorResponse('奖牌榜获取失败'),
  },
})

export function registerOlympicsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { event, forceUpdate } = c.req.valid('query')
    const data = await getOlympicsMedals(event, forceUpdate)

    return respondJson(c, data, {
      text: (value) =>
        `${value.event.name}\n更新时间: ${value.updated}\n\n${value.items
          .map(
            (item, index) =>
              `${index + 1}. ${item.name} 金${item.gold} 银${item.silver} 铜${item.bronze} 共 ${item.total}`,
          )
          .join('\n')}`,
    })
  })
}
