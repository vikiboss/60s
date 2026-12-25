import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const QuarkItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  cover: z.string(),
  url: z.string(),
  published: z.string(),
  publishedAt: z.number().int(),
})

function normalizeImageUrl(value: unknown): string {
  const url = String(value ?? '').trim()
  if (!url) return ''
  if (url.startsWith('//')) return `https:${url}`
  if (url.startsWith('http://')) return `https://${url.slice('http://'.length)}`
  return url.startsWith('https://') ? url : ''
}

function pickCover(article: any): string {
  const candidates = [
    ...(Array.isArray(article.thumbnails) ? article.thumbnails : []),
    ...(Array.isArray(article.images) ? article.images : []),
  ]
  for (const image of candidates) {
    const url = normalizeImageUrl(image?.url)
    if (url) return url
  }
  return ''
}

async function fetchQuark() {
  const api =
    'https://iflow.quark.cn/iflow/api/v1/article/aggregation?aggregation_id=16665090098771297825&count=50&bottom_pos=0'
  const body = await fetchJson<any>(api)
  const articles: any[] = body?.data?.articles ?? []

  return articles.map((article) => ({
    id: String(article.id ?? ''),
    title: String(article.title ?? ''),
    description: String(article.summary ?? '')
      .replace(/[，；,;。]?(查看)?((更多)|(详情))(>>)?/, '。')
      .replace(/>>/, '。'),
    cover: pickCover(article),
    url: `https://123.quark.cn/detail?item_id=${article.id}`,
    published: article.publish_time ? dayjs(article.publish_time).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : '',
    publishedAt: Number(article.publish_time ?? 0) || 0,
  }))
}

export function getQuarkHot(forceUpdate = false) {
  return withCache('hot:quark', HOT_CACHE_TTL, fetchQuark, forceUpdate)
}
