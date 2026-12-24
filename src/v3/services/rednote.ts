import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { fetchTopHub, HOT_CACHE_TTL } from '../lib/hot.ts'

export const RednoteItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  score: z.string(),
  wordType: z.string(),
  icon: z.string(),
  url: z.string(),
})

async function fetchRednote() {
  try {
    const body = await fetchJson<any>('https://edith.xiaohongshu.com/api/sns/v1/search/hot_list', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        referer: 'https://app.xhs.cn/',
      },
    })
    const items: any[] = body?.data?.items ?? []
    if (items.length) {
      return items.map((item, index) => ({
        rank: index + 1,
        title: String(item.title ?? ''),
        score: String(item.score ?? ''),
        wordType: String(item.word_type ?? ''),
        icon: String(item.icon ?? ''),
        url: `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(item.title ?? '')}&type=51`,
      }))
    }
  } catch {
    // 回退到聚合源
  }

  const list = await fetchTopHub('L4MdA5ldxD')
  return list.map((item) => ({
    rank: item.rank,
    title: item.title,
    score: item.score,
    wordType: '',
    icon: '',
    url: item.url,
  }))
}

export function getRednoteHot(forceUpdate = false) {
  return withCache('hot:rednote', HOT_CACHE_TTL, fetchRednote, forceUpdate)
}
