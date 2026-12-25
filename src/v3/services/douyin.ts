import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { formatTimestamp, HOT_CACHE_TTL } from '../lib/hot.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const DouyinItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  hotValue: z.number(),
  cover: z.string(),
  url: z.string(),
  event: z.string(),
  eventAt: z.number().int(),
  active: z.string(),
  activeAt: z.number().int(),
})

async function fetchDouyin() {
  const body = await fetchJson<any>('https://aweme-lq.snssdk.com/aweme/v1/hot/search/list/?aid=1128&version_code=880')
  const data = body?.data ?? {}
  const list: any[] = data.word_list ?? []
  const active =
    data.active_time && dayjs(data.active_time).isValid()
      ? dayjs(data.active_time).tz(TZ_SHANGHAI).format(DATETIME_FORMAT)
      : ''
  const activeAt = active ? dayjs(active).valueOf() : 0

  return list.map((item) => {
    const eventAt = item.event_time ? item.event_time * 1000 : 0

    return {
      id: String(item.sentence_id ?? ''),
      title: item.word ?? '',
      hotValue: item.hot_value ?? 0,
      cover: item.word_cover?.url_list?.[0] ?? '',
      url: item.word ? `https://www.douyin.com/search/${encodeURIComponent(item.word)}` : '',
      event: formatTimestamp(eventAt),
      eventAt,
      active,
      activeAt,
    }
  })
}

export function getDouyinHot(forceUpdate = false) {
  return withCache('hot:douyin', HOT_CACHE_TTL, fetchDouyin, forceUpdate)
}
