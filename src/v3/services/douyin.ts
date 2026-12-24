import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { formatTimestamp, HOT_CACHE_TTL } from '../lib/hot.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const DouyinItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  hotValue: z.number(),
  cover: z.string(),
  url: z.string(),
  eventTime: z.string(),
  eventTimeAt: z.number().int(),
  activeTime: z.string(),
  activeTimeAt: z.number().int(),
})

async function fetchDouyin() {
  const body = await fetchJson<any>('https://aweme-lq.snssdk.com/aweme/v1/hot/search/list/?aid=1128&version_code=880')
  const data = body?.data ?? {}
  const list: any[] = data.word_list ?? []
  const activeTime =
    data.active_time && dayjs(data.active_time).isValid() ? dayjs(data.active_time).tz(TZ_SHANGHAI).format() : ''
  const activeTimeAt = activeTime ? dayjs(activeTime).valueOf() : 0

  return list.map((item, index) => {
    const eventTimeAt = item.event_time ? item.event_time * 1000 : 0

    return {
      rank: index + 1,
      title: item.word ?? '',
      hotValue: item.hot_value ?? 0,
      cover: item.word_cover?.url_list?.[0] ?? '',
      url: item.word ? `https://www.douyin.com/search/${encodeURIComponent(item.word)}` : '',
      eventTime: formatTimestamp(eventTimeAt),
      eventTimeAt,
      activeTime,
      activeTimeAt,
    }
  })
}

export function getDouyinHot(forceUpdate = false) {
  return withCache('hot:douyin', HOT_CACHE_TTL, fetchDouyin, forceUpdate)
}
