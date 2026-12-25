import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { HotQuerySchema } from '../schemas/common.ts'
import { getKuanHot, KuanSchema } from '../services/kuan.ts'

const route = createRoute({
  method: 'get',
  path: '/kuan',
  tags: ['热搜榜单'],
  summary: '酷安热门话题',
  description: '获取酷安热门话题列表。',
  request: { query: HotQuerySchema },
  responses: {
    200: successResponse(KuanSchema, '酷安热门话题'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerKuanRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { limit, forceUpdate } = c.req.valid('query')
    const data = await getKuanHot(forceUpdate)
    const topics = data.topics.slice(0, limit)
    return respondJson(
      c,
      { ...data, topics, topicCount: topics.length },
      {
        text: (value) =>
          `酷安热门话题\n\n${value.topics.map((item, index) => `${index + 1}. ${item.title}`).join('\n')}`,
      },
    )
  })
}
