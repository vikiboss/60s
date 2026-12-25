import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getGoldPrice, GoldPriceSchema } from '../services/gold-price.ts'

const route = createRoute({
  method: 'get',
  path: '/gold-price',
  tags: ['生活服务'],
  summary: '今日金价',
  description: '获取贵金属实时行情、各大金店金价、银行金条金价及黄金回收价格。',
  request: { query: CacheQuerySchema },
  responses: {
    200: successResponse(GoldPriceSchema, '今日金价'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerGoldPriceRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const data = await getGoldPrice(forceUpdate)

    return respondJson(c, data, {
      text: (value) => {
        const metals = value.metals.map((metal) => `${metal.name}: ${metal.sellPrice}${metal.unit}`).join('\n')
        const stores = value.stores.map((store) => `${store.brand}: ${store.price}`).join('\n')
        const banks = value.banks.map((bank) => `${bank.bank}: ${bank.price}`).join('\n')
        const recycle = value.recycle.map((item) => `${item.type}: ${item.price}`).join('\n')
        return `贵金属价格 (${value.date})\n\n实时行情\n${metals}\n\n各大金店今日金价\n${stores}\n\n银行金条今日金价\n${banks}\n\n黄金回收今日金价\n${recycle}`
      },
    })
  })
}
