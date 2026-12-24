import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'

export const DongchediItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  url: z.string(),
  score: z.number(),
  scoreText: z.string(),
})

async function fetchDongchedi() {
  const body = await fetchJson<any>(
    'https://www.dongchedi.com/motor/searchpage/launcher/main/v1/?aid=1839&app_name=auto_web_pc',
    { headers: { Referer: 'https://www.dongchedi.com/' } },
  )
  const board = ((body?.data?.rank_board ?? []) as any[]).find((item) => item.rank_code === 0)
  const list: any[] = board?.tops ?? []

  return list.map((item, index) => {
    const score = Number(item.score ?? 0) || 0
    return {
      rank: index + 1,
      title: String(item.title ?? ''),
      url: `https://www.dongchedi.com/search?keyword=${encodeURIComponent(item.title ?? '')}`,
      score,
      scoreText: score >= 10000 ? `${(score / 10000).toFixed(1)}w` : score ? String(score) : '',
    }
  })
}

export function getDongchediHot(forceUpdate = false) {
  return withCache('hot:dongchedi', HOT_CACHE_TTL, fetchDongchedi, forceUpdate)
}
