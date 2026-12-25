import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getOlympicEvents, OlympicEventSchema } from '../services/olympics-events.ts'

const route = createRoute({
  method: 'get',
  path: '/static/olympics-events',
  tags: ['静态数据'],
  summary: '奥运会赛事列表',
  description:
    '辅助静态接口：获取历届夏季和冬季奥运会赛事 ID 与名称列表，供 /v3/olympics-medals 接口的 event 参数参考。',
  responses: {
    200: successResponse(z.array(OlympicEventSchema), '奥运会赛事列表'),
    502: errorResponse('数据获取失败'),
  },
})

export function registerOlympicsEventsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) =>
    respondJson(c, getOlympicEvents(), {
      text: (items) =>
        `奥运会赛事列表\n\n${items
          .map((item) => `${item.year} ${item.name}（${item.seasonLabel}奥运会）\n${item.url}`)
          .join('\n\n')}`,
    }),
  )
}
