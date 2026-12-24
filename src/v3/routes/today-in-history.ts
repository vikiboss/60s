import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getTodayInHistory, HistorySchema } from '../services/today-in-history.ts'

const route = createRoute({
  method: 'get',
  path: '/today-in-history',
  tags: ['新闻资讯'],
  summary: '历史上的今天',
  description: '获取指定日期历史上发生的事件。',
  request: {
    query: CacheQuerySchema.extend({
      date: z.iso.date().optional().openapi({ description: '日期（YYYY-MM-DD），默认今天' }),
    }),
  },
  responses: {
    200: successResponse(HistorySchema, '历史上的今天'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerTodayInHistoryRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { date, forceUpdate } = c.req.valid('query')
    const data = await getTodayInHistory(date, forceUpdate)

    return respondJson(c, data, {
      text: (value) =>
        `历史上的今天（${value.date}）\n\n${value.items
          .map((item, index) => `${index + 1}. ${item.title}（${item.year} 年）`)
          .join('\n')}`,
    })
  })
}
