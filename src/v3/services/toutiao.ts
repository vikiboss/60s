import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'

export const ToutiaoItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  hotValue: z.number(),
  cover: z.string(),
  url: z.string(),
})

async function fetchToutiao() {
  const body = await fetchJson<any>('https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc')
  const list: any[] = body?.data ?? []

  return list.map((item) => ({
    id: String(item.ClusterIdStr ?? ''),
    title: item.Title ?? '',
    hotValue: Number(item.HotValue ?? 0),
    cover: item.Image?.url ?? '',
    url: String(item.Url ?? '')
      .split('?')[0]
      .replace(/\/$/, ''),
  }))
}

export function getToutiaoHot(forceUpdate = false) {
  return withCache('hot:toutiao', HOT_CACHE_TTL, fetchToutiao, forceUpdate)
}
