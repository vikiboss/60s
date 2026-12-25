import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { successResponse } from '../lib/openapi.ts'
import { getOlympicEvents, OLYMPIC_SEASON_LABELS, OlympicEventSchema } from '../services/olympics-events.ts'

const route = createRoute({
  method: 'get',
  path: '/static/olympics-events',
  tags: ['静态数据'],
  summary: '奥运会赛事列表',
  description:
    '辅助静态接口：获取历届夏季和冬季奥运会赛事 ID、名称、年份和季节列表，供 /v3/olympics 接口的 event 参数参考。',
  responses: {
    200: successResponse(OlympicEventSchema.array(), '奥运会赛事列表'),
  },
})

export function registerOlympicsEventsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) =>
    respondJson(c, getOlympicEvents(), {
      text: (items) =>
        `奥运会赛事列表\n\n${items
          .map((item) => `${item.id} ${item.name}（${item.year} ${OLYMPIC_SEASON_LABELS[item.season]}）`)
          .join('\n')}`,
    }),
  )
}
