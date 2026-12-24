import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { fetchTopHub, HOT_CACHE_TTL } from '../lib/hot.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const KuanTopicSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  description: z.string(),
  logo: z.string(),
  cover: z.string(),
  url: z.string(),
  followerCount: z.number().int(),
  commentCount: z.number().int(),
  hotness: z.number().int(),
  rating: z.object({ score: z.number(), ratingCount: z.number().int() }),
  created: z.string(),
  createdAt: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

export const KuanSchema = z.object({
  topics: z.array(KuanTopicSchema),
  topicCount: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

async function fetchKuan() {
  const now = Date.now()
  try {
    return await fetchKuanApi(now)
  } catch {
    const list = await fetchTopHub('12owD90vNV')
    return {
      topics: list.map((item, index) => ({
        id: Number(item.url.match(/\/(\d+)$/)?.[1] ?? index + 1),
        title: item.title,
        description: '',
        logo: '',
        cover: '',
        url: item.url,
        followerCount: 0,
        commentCount: 0,
        hotness: 0,
        rating: { score: 0, ratingCount: 0 },
        created: '',
        createdAt: 0,
        updated: dayjs(now).tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
        updatedAt: now,
      })),
      topicCount: list.length,
      updated: dayjs(now).tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
      updatedAt: now,
    }
  }
}

async function fetchKuanApi(now: number) {
  const url = 'https://api.coolapk.com/v6/page/dataList?url=%23%2Ftopic%2FtagList'
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    'X-App-Id': 'com.coolapk.market',
    'X-App-Token': 'v3JDJ5JDEwJE5qaGpOMk0xTlRrdk1HRmpOVE13TmVLY203MlBIMG1vNWUxaWdUd2J1aXpQZ21GYWliSW5D',
    'X-App-Version': '15.5.1',
    'X-Api-Version': '15',
    'X-App-Device':
      '0UzMjlTZ1MWZyYDNlVTM3AyOzlXZr1CdzVGdgEDMw4CNxETMyIjLxE1SUByODhDRBJVO0AzMyAyOp1GZlJFI7kWbvFWaYByOgsDI7AyOhV2TqNXYVdWR3cXQ6hjZYNTWORkY5IXajZzbOl0bfpkaIVFR',
    'X-App-Supported': '2508251',
  }
  const body = await fetchJson<any>(url, { headers })
  const list: any[] = body?.data ?? []

  return {
    topics: list.map((item) => ({
      id: Number(item.id ?? 0),
      title: String(item.title ?? ''),
      description: String(item.description ?? ''),
      logo: String(item.logo ?? ''),
      cover: String(item.cover ?? ''),
      url: `https://www.coolapk.com${item.url ?? ''}`,
      followerCount: Number(item.follownum ?? 0) || 0,
      commentCount: Number(item.commentnum ?? 0) || 0,
      hotness: Number(item.hot_num ?? 0) || 0,
      rating: {
        score: Number.parseFloat(item.star_average_score) || 0,
        ratingCount: Number(item.star_total_count ?? 0) || 0,
      },
      created: item.dateline
        ? dayjs(item.dateline * 1000)
            .tz(TZ_SHANGHAI)
            .format(DATETIME_FORMAT)
        : '',
      createdAt: Number(item.dateline ?? 0) * 1000,
      updated: item.lastupdate
        ? dayjs(item.lastupdate * 1000)
            .tz(TZ_SHANGHAI)
            .format(DATETIME_FORMAT)
        : '',
      updatedAt: Number(item.lastupdate ?? 0) * 1000,
    })),
    topicCount: list.length,
    updated: dayjs(now).tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
    updatedAt: now,
  }
}

export function getKuanHot(forceUpdate = false) {
  return withCache('hot:kuan', HOT_CACHE_TTL, fetchKuan, forceUpdate)
}
