import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { formatTimestamp, HOT_CACHE_TTL } from '../lib/hot.ts'

export const ZhihuItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  cover: z.string(),
  url: z.string(),
  created: z.string(),
  createdAt: z.number().int(),
})

async function fetchZhihu() {
  const body = await fetchJson<any>('https://api.zhihu.com/topstory/hot-lists/total?limit=30')
  const list: any[] = body?.data ?? []

  return list.map((item) => {
    const target = item.target ?? {}
    const targetUrl = String(target.url ?? '')
    const createdAt = target.created ? target.created * 1000 : 0

    return {
      id: targetUrl.match(/\/(\d+)(?:\?.*)?$/)?.[1] ?? '', // target.id 数字精度不足，从 URL 取完整 ID
      title: target.title ?? '',
      description: target.excerpt ?? '',
      cover: item.children?.[0]?.thumbnail ?? '',
      url: targetUrl.replace('api.', 'www.').replace('questions', 'question'),
      created: formatTimestamp(createdAt),
      createdAt,
    }
  })
}

export function getZhihuHot(forceUpdate = false) {
  return withCache('hot:zhihu', HOT_CACHE_TTL, fetchZhihu, forceUpdate)
}
