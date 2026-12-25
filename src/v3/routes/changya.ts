import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { ChangyaSchema, getChangya } from '../services/changya.ts'

const route = createRoute({
  method: 'get',
  path: '/changya',
  tags: ['趣味内容'],
  summary: '唱鸭随机作品',
  description: '随机获取一首唱鸭用户演唱作品。',
  responses: {
    200: successResponse(ChangyaSchema, '唱鸭随机作品'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerChangyaRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const data = await getChangya()

    return respondJson(c, data, {
      text: (value) => value.audio.mp3 || value.audio.wav,
    })
  })
}
