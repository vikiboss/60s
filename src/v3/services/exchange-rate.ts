import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 60 * 60 * 1000

const RateItemSchema = z.object({
  currency: z.string(),
  rate: z.number(),
})

export const ExchangeRateSchema = z.object({
  base: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
  nextUpdated: z.string(),
  nextUpdatedAt: z.number().int(),
  rates: z.array(RateItemSchema),
})

async function fetchExchangeRate(currency: string) {
  const response = await fetchJson<any>(`https://open.er-api.com/v6/latest/${currency}`)

  if (response?.result !== 'success' || !response.rates) {
    throw new HTTPException(502, { message: `获取 ${currency} 汇率失败` })
  }

  const updatedAt = (response.time_last_update_unix ?? 0) * 1000
  const nextUpdatedAt = (response.time_next_update_unix ?? 0) * 1000

  return {
    base: response.base_code ?? currency,
    updated: updatedAt ? dayjs(updatedAt).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : '',
    updatedAt,
    nextUpdated: nextUpdatedAt ? dayjs(nextUpdatedAt).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : '',
    nextUpdatedAt,
    rates: Object.entries(response.rates as Record<string, number>)
      .map(([code, rate]) => ({ currency: code, rate }))
      .toSorted((a, b) => a.currency.localeCompare(b.currency)),
  }
}

export function getExchangeRate(currency = 'CNY', forceUpdate = false) {
  const base = currency.toUpperCase()
  return withCache(`finance:exchange:${base}`, CACHE_TTL, () => fetchExchangeRate(base), forceUpdate)
}
