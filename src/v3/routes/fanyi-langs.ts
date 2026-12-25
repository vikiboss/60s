import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { successResponse } from '../lib/openapi.ts'
import { getFanyiLangs, LangSchema } from '../services/fanyi-langs.ts'

const route = createRoute({
  method: 'get',
  path: '/static/fanyi-langs',
  tags: ['静态数据'],
  summary: '翻译支持语言列表',
  description: '辅助静态接口：获取翻译服务支持的语言代码列表，供 /v3/fanyi 接口的 from/to 参数参考。',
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
