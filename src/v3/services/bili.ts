import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'

export const BiliItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
})

function mapItems(list: any[]) {
  return list.map((item) => {
    const keyword = String(item.keyword || item.show_name || '')
    return {
      id: String(item.hot_id ?? ''),
      title: keyword,
      url: keyword ? `https://search.bilibili.com/all?keyword=${encodeURIComponent(keyword)}` : '',
    }
  })
}

async function fetchBili() {
  try {
    const body = await fetchJson<any>('https://s.search.bilibili.com/main/hotword?limit=50')
    const list: any[] = body?.list ?? []
    if (list.length) return mapItems(list)
  } catch {
    // 尝试备用接口
  }

  try {
    const body = await fetchJson<any>('https://api.bilibili.com/x/web-interface/wbi/search/square?limit=50')
    const list: any[] = body?.data?.trending?.list ?? []
    if (list.length) return mapItems(list)
  } catch {
    // 尝试备用接口
  }

  const body = await fetchJson<any>('https://app.bilibili.com/x/v2/search/trending/ranking?limit=50')
  const list: any[] = (body?.data?.list ?? []).filter((item: any) => Number(item?.is_commercial) === 0)

  return mapItems(list)
}

export function getBiliHot(forceUpdate = false) {
  return withCache('hot:bili', HOT_CACHE_TTL, fetchBili, forceUpdate)
}
