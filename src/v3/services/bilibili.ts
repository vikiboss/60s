import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'

export const BiliItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  url: z.string(),
})

async function fetchBilibili() {
  try {
    const body = await fetchJson<any>('https://api.bilibili.com/x/web-interface/wbi/search/square?limit=50')
    const list: any[] = body?.data?.trending?.list ?? []
    if (list.length) {
      return list.map((item, index) => ({
        rank: index + 1,
        title: item.keyword || item.show_name || '',
        url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(item.keyword || item.show_name || '')}`,
      }))
    }
  } catch {
    // 尝试备用接口
  }

  const body = await fetchJson<any>('https://app.bilibili.com/x/v2/search/trending/ranking?limit=50')
  const list: any[] = (body?.data?.list ?? []).filter((item: any) => Number(item?.is_commercial) === 0)

  return list.map((item, index) => ({
    rank: index + 1,
    title: item.keyword || item.show_name || '',
    url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(item.keyword || item.show_name || '')}`,
  }))
}

export function getBilibiliHot(forceUpdate = false) {
  return withCache('hot:bilibili', HOT_CACHE_TTL, fetchBilibili, forceUpdate)
}
