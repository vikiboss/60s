import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getLyric, LyricSchema } from '../services/lyric.ts'

const route = createRoute({
  method: 'get',
  path: '/lyric',
  tags: ['实用工具'],
  summary: '歌词搜索',
  description: '按歌曲名或关键词搜索 QQ 音乐歌词。',
  request: {
    query: z.object({
      query: z.string().trim().min(1).openapi({ description: '歌曲名或关键词' }),
      clean: z.stringbool().optional().default(true).openapi({ description: '过滤制作信息行，默认 true' }),
    }),
  },
  responses: {
    200: successResponse(LyricSchema, '歌词'),
    404: errorResponse('未找到歌曲或歌词'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerLyricRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { query, clean } = c.req.valid('query')
    const data = await getLyric(query, clean)

    return respondJson(c, data, {
      text: (value) => value.formatted,
    })
  })
}
