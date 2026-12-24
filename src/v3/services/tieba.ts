import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { formatScore, HOT_CACHE_TTL } from '../lib/hot.ts'

export const TiebaItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  description: z.string(),
  abstract: z.string(),
  score: z.number(),
  scoreText: z.string(),
  avatar: z.string().nullable(),
  url: z.string(),
})

async function fetchTieba() {
  const body = await fetchJson<any>('https://tieba.baidu.com/hottopic/browse/topicList')
  const list: any[] = body?.data?.bang_topic?.topic_list ?? []

  return list.map((item, index) => {
    const score = Number(item.discuss_num ?? 0) || 0

    return {
      rank: index + 1,
      title: item.topic_name ?? '',
      description: item.topic_desc ?? '',
      abstract: item.abstract ?? '',
      score,
      scoreText: formatScore(score),
      avatar: item.topic_avatar || item.topic_default_avatar || null,
      url: item.topic_url ?? '',
    }
  })
}

export function getTiebaHot(forceUpdate = false) {
  return withCache('hot:tieba', HOT_CACHE_TTL, fetchTieba, forceUpdate)
}
