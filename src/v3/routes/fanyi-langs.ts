import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { successResponse } from '../lib/openapi.ts'
import { getFanyiLangs, LangSchema } from '../services/fanyi-langs.ts'

const route = createRoute({
  method: 'get',
  path: '/fanyi-langs',
  tags: ['实用工具'],
  summary: '翻译支持语言列表',
  description: '获取翻译服务支持的语言列表。',
  responses: {
    200: successResponse(LangSchema.array(), '语言列表'),
  },
})

export function registerFanyiLangsRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const langs = await getFanyiLangs()
    return respondJson(c, langs, {
      text: (items) => items.map((item) => `${item.code}\t${item.label}\t${item.alphabet}`).join('\n'),
    })
  })
}
