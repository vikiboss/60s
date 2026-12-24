import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { ExchangeRateSchema, getExchangeRate } from '../services/exchange-rate.ts'

const route = createRoute({
  method: 'get',
  path: '/exchange-rate',
  tags: ['生活服务'],
  summary: '汇率查询',
  description: '获取以指定货币为基准的实时汇率列表。',
  request: {
    query: CacheQuerySchema.extend({
      currency: z
        .string()
        .regex(/^[A-Za-z]{3}$/, '货币代码需为 3 位字母')
        .optional()
        .openapi({ description: '基准货币代码（ISO 4217），默认 CNY' }),
    }),
  },
  responses: {
    200: successResponse(ExchangeRateSchema, '汇率列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerExchangeRateRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { currency, forceUpdate } = c.req.valid('query')
    const data = await getExchangeRate(currency, forceUpdate)

    return respondJson(c, data, {
      text: (value) =>
        `${value.base} 汇率\n\n${value.rates
          .slice(0, 20)
          .map((item) => `${item.currency} => ${item.rate}`)
          .join('\n')}`,
    })
  })
}
