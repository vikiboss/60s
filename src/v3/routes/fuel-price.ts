import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { FuelPriceSchema, getFuelPrice } from '../services/fuel-price.ts'

const route = createRoute({
  method: 'get',
  path: '/fuel-price',
  tags: ['生活服务'],
  summary: '今日油价',
  description: '获取指定地区今日油价及下次调价预测。',
  request: {
    query: CacheQuerySchema.extend({
      region: z.string().trim().min(1).optional().default('北京').openapi({ description: '地区名称，默认 北京' }),
    }),
  },
  responses: {
    200: successResponse(FuelPriceSchema, '今日油价'),
    400: errorResponse('暂不支持该地区'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerFuelPriceRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { region, forceUpdate } = c.req.valid('query')
    const data = await getFuelPrice(region, forceUpdate)

    return respondJson(c, data, {
      text: (value) =>
        `今日油价 (${value.region})\n\n${value.items.map((item) => `${item.name}: ${item.priceText}`).join('\n')}${value.trend ? `\n\n${value.trend.description}` : ''}\n\n更新时间: ${value.updated}`,
    })
  })
}
