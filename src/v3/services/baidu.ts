import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { formatScore, HOT_CACHE_TTL } from '../lib/hot.ts'

export const BaiduHotItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  description: z.string(),
  score: z.number(),
  scoreText: z.string(),
  cover: z.string().nullable(),
  tag: z.string().nullable(),
  tagText: z.string().nullable(),
  url: z.string(),
})

async function fetchBaiduHot() {
  const html = await fetchText('https://top.baidu.com/board?tab=realtime')
  const raw = html.match(/<!--s-data:(.*?)-->/s)?.[1] ?? '{}'
  const data: any[] = JSON.parse(raw.replace(/\\-/g, '-'))?.data?.cards?.[0]?.content ?? []
  const hotTagMap: Record<string, string | null> = { '0': null, '1': '新', '3': '热' }

  return data
    .filter((item) => !item.isTop)
    .map((item, index) => {
      const score = Number.parseInt(item.hotScore ?? '0', 10) || 0

      return {
        rank: index + 1,
        title: item.word ?? '',
        description: item.desc ?? '',
        score,
        scoreText: formatScore(score),
        cover: item.img || null,
        tag: item.hotTag ?? null,
        tagText: hotTagMap[item.hotTag] ?? null,
        url: String(item.url ?? '').startsWith('http') ? item.url : `https://www.baidu.com${item.url ?? ''}`,
      }
    })
}

export function getBaiduHot(forceUpdate = false) {
  return withCache('hot:baidu', HOT_CACHE_TTL, fetchBaiduHot, forceUpdate)
}
