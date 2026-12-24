import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import type { V3Env } from '../env.ts'
import { jsonToMarkdown } from '../lib/markdown.ts'
import { negotiateResponse } from '../lib/negotiate.ts'
import { errorResponse } from '../lib/openapi.ts'
import { withMeta } from '../lib/response.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { BingDailySchema, getBingDaily } from '../services/bing-daily.ts'

const route = createRoute({
  method: 'get',
  path: '/bing-daily',
  tags: ['生活服务'],
  summary: '必应每日壁纸',
  description: '获取必应每日壁纸图片及说明。支持通过 format=image 或 format=image-4k 获取默认分辨率或 4K 图片。',
  request: { query: CacheQuerySchema },
  responses: {
    200: {
      description: '必应每日壁纸',
      content: {
        'application/json': {
          schema: z.object({ data: BingDailySchema, meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
        'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerBingDailyRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const data = await getBingDaily(forceUpdate)

    return negotiateResponse(c, data, [
      {
        mediaType: 'application/json',
        render: (value, ctx) => JSON.stringify(withMeta(ctx, value), null, 2),
      },
      { mediaType: 'text/plain', render: (value) => value.cover },
      { mediaType: 'text/markdown', render: jsonToMarkdown },
      {
        mediaType: 'image/jpeg',
        formats: ['image'],
        render: (value, ctx) => {
          if (!value.cover) throw new HTTPException(502, { message: '必应壁纸图片地址不存在' })
          return ctx.redirect(value.cover)
        },
      },
      {
        mediaType: 'image/jpeg',
        formats: ['image-4k'],
        render: (value, ctx) => {
          if (!value.cover4k) throw new HTTPException(502, { message: '必应壁纸 4K 图片地址不存在' })
          return ctx.redirect(value.cover4k)
        },
      },
    ])
  })
}
