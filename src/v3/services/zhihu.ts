import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { formatTimestamp, HOT_CACHE_TTL } from '../lib/hot.ts'

export const ZhihuItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  cover: z.string(),
  heatText: z.string(),
  answerCount: z.number().int(),
  followerCount: z.number().int(),
  commentCount: z.number().int(),
  created: z.string(),
  createdAt: z.number().int(),
  url: z.string(),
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
      heatText: item.detail_text ?? '',
      answerCount: target.answer_count ?? 0,
      followerCount: target.follower_count ?? 0,
      commentCount: target.comment_count ?? 0,
      created: formatTimestamp(createdAt),
      createdAt,
      url: targetUrl.replace('api.', 'www.').replace('questions', 'question'),
    }
  })
}

export function getZhihuHot(forceUpdate = false) {
  return withCache('hot:zhihu', HOT_CACHE_TTL, fetchZhihu, forceUpdate)
}
