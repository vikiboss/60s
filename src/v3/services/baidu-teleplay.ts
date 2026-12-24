import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { formatScore, HOT_CACHE_TTL } from '../lib/hot.ts'

export const TeleplayItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  description: z.string(),
  score: z.number(),
  scoreText: z.string(),
  cover: z.string().nullable(),
  url: z.string(),
})

async function fetchBaiduTeleplay() {
  const html = await fetchText('https://top.baidu.com/board?tab=teleplay')
  const raw = html.match(/<!--s-data:(.*?)-->/s)?.[1] ?? '{}'
  const data: any[] = JSON.parse(raw.replace(/\\-/g, '-'))?.data?.cards?.[0]?.content ?? []

  return data.map((item, index) => {
    const score = Number.parseInt(item.hotScore ?? '0', 10) || 0
    return {
      rank: index + 1,
      title: String(item.word ?? ''),
      description: String(item.desc ?? ''),
      score,
      scoreText: formatScore(score),
      cover: item.img || null,
      url: String(item.url ?? '').startsWith('http') ? item.url : `https://www.baidu.com${item.url ?? ''}`,
    }
  })
}

export function getBaiduTeleplay(forceUpdate = false) {
  return withCache('hot:baidu:teleplay', HOT_CACHE_TTL, fetchBaiduTeleplay, forceUpdate)
}
