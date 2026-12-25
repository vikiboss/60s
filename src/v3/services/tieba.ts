import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'

export const TiebaItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  cover: z.string(),
  url: z.string(),
})

async function fetchTieba() {
  const body = await fetchJson<any>('https://tieba.baidu.com/hottopic/browse/topicList')
  const list: any[] = body?.data?.bang_topic?.topic_list ?? []

  return list.map((item) => ({
    id: String(item.topic_id ?? ''),
    title: item.topic_name ?? '',
    description: item.topic_desc ?? '',
    cover: item.topic_pic || item.topic_avatar || item.topic_default_avatar || '',
    url: String(item.topic_url ?? '').replace(/&amp;/g, '&'),
  }))
}

export function getTiebaHot(forceUpdate = false) {
  return withCache('hot:tieba', HOT_CACHE_TTL, fetchTieba, forceUpdate)
}
