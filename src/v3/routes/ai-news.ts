import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { AINewsSchema, getAINews } from '../services/ai-news.ts'

const route = createRoute({
  method: 'get',
  path: '/ai-news',
  tags: ['新闻资讯'],
  summary: 'AI 资讯快报',
  description: '获取每日 AI 资讯快报，支持指定日期或返回全部历史资讯。',
  request: {
    query: CacheQuerySchema.extend({
      date: z.iso.date().optional().openapi({ description: '日期（YYYY-MM-DD），默认昨天' }),
      all: z.stringbool().optional().default(false).openapi({ description: '是否返回全部历史资讯，默认 false' }),
    }),
  },
  responses: {
    200: successResponse(AINewsSchema, 'AI 资讯快报'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerAiNewsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { date, all, forceUpdate } = c.req.valid('query')
    const data = await getAINews(date, all, forceUpdate)

    return respondJson(c, data, {
      text: (value) =>
        `AI 资讯快报（${value.date}）\n\n${
          value.news.length
            ? value.news
                .map(
                  (item, index) =>
                    `${index + 1}. ${item.title}\n\n${item.description}（来自: ${item.source}）\n\n> 详情: ${item.url}`,
                )
                .join('\n\n')
            : '暂无 AI 资讯'
        }`,
    })
  })
}
