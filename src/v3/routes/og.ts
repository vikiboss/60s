import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getOgInfo, OgSchema } from '../services/og.ts'

const OgQuerySchema = CacheQuerySchema.extend({
  url: z.string().trim().min(1).openapi({ description: '目标网页 URL，可省略 https:// 前缀' }),
})

const route = createRoute({
  method: 'get',
  path: '/og',
  tags: ['实用工具'],
  summary: 'Open Graph 信息解析',
  description: '解析目标网页的标题、描述和预览图；只读取页面头部并按需缓存，传 forceUpdate=1 可强制刷新。',
  request: {
    query: OgQuerySchema,
  },
  responses: {
    200: successResponse(OgSchema, 'Open Graph 信息'),
    400: errorResponse('URL 无效或不支持'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerOgRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { url, forceUpdate } = c.req.valid('query')
    const data = await getOgInfo(url, forceUpdate)

    return respondJson(c, data, {
      text: (value) => {
        const lines = [`标题: ${value.title}`, `描述: ${value.description}`]
        if (value.cover) lines.push(`预览图: ${value.cover}`)
        return lines.join('\n')
      },
    })
  })
}
