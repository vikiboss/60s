import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { jsonToMarkdown } from '../lib/markdown.ts'
import { negotiateResponse } from '../lib/negotiate.ts'
import { withMeta } from '../lib/response.ts'
import { ErrorSchema } from '../schemas/error.ts'
import { DailyNewsResponseSchema, fetchImage, getDailyNews } from '../services/60s.ts'

const SixtySecondsQuerySchema = z.object({
  date: z.iso.date().optional().openapi({ description: '日期（YYYY-MM-DD），不传则返回最近可用的数据' }),
  forceUpdate: z.stringbool().optional().default(false).openapi({ description: '是否忽略缓存强制更新，默认 false' }),
})

const route = createRoute({
  method: 'get',
  path: '/60s',
  tags: ['新闻资讯'],
  summary: '每天 60 秒读懂世界',
  description: '获取每日 60s 新闻简报。通过 Accept 请求头或 format 参数选择 JSON、纯文本、Markdown 或 PNG 图片。',
  request: {
    query: SixtySecondsQuerySchema,
  },
  responses: {
    200: {
      description: '每日 60s 数据',
      content: {
        'application/json': {
          schema: DailyNewsResponseSchema,
        },
        'text/plain': {
          schema: z.string(),
          example: '每天 60s 读懂世界（2026-12-22）\n\n1. 新闻标题\n\n【微语】微语内容',
        },
        'text/markdown': {
          schema: z.string(),
          example: 'date: 2026-12-22\nnews:\n  - title: 新闻标题\n    url: https://example.com',
        },
        'image/png': {
          schema: z.string().openapi({ format: 'binary' }),
        },
      },
    },
    400: {
      description: '参数校验失败',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    404: {
      description: '未找到对应日期的数据',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    406: {
      description: '不支持的响应类型',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    502: {
      description: '上游数据或图片获取失败',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
})

export function register60sRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { date, forceUpdate } = c.req.valid('query')
    const data = await getDailyNews(date, forceUpdate)

    return negotiateResponse(c, data, [
      {
        mediaType: 'application/json',
        render: (data, ctx) => JSON.stringify(withMeta(ctx, data), null, 2),
      },
      {
        mediaType: 'text/plain',
        render: (data) => {
          const news = data.news
            .map((item, index) => `${index + 1}. ${typeof item === 'string' ? item : item.title}`)
            .join('\n')
          const tip = data.tip ? `\n\n【微语】${data.tip}` : ''
          return `每天 60s 读懂世界（${data.date}）\n\n${news}${tip}`
        },
      },
      {
        mediaType: 'text/markdown',
        render: jsonToMarkdown,
      },
      {
        mediaType: 'image/png',
        formats: ['png', 'image'],
        render: async (data) => fetchImage(data),
      },
    ])
  })
}
