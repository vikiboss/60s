import { z } from '@hono/zod-openapi'
import { load } from 'cheerio'

import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 10 * 60 * 1000

export const ITNewsItemSchema = z.object({
  title: z.string(),
  description: z.string(),
  url: z.string(),
  published: z.string(),
  publishedAt: z.number().int(),
})

async function fetchITNews() {
  const xml = await fetchText('https://www.ithome.com/rss/')
  const $ = load(xml, { xmlMode: true })
  const items: Array<z.infer<typeof ITNewsItemSchema>> = []

  $('item').each((_, el) => {
    const title = $(el).find('title').first().text().trim()
    const url = $(el).find('link').first().text().trim()
    const rawDescription = $(el).find('description').first().text() ?? ''
    const description = rawDescription.replace(/<[^>]+>/g, '').trim()
    const pubDate = $(el).find('pubDate').first().text().trim()
    const parsedTimestamp = pubDate ? new Date(pubDate).getTime() : Date.now()
    const publishedAt = Number.isNaN(parsedTimestamp) ? Date.now() : parsedTimestamp

    if (title && url) {
      items.push({
        title,
        description: description.length >= 360 ? `${description.slice(0, 360)}...` : description,
        url,
        published: dayjs(publishedAt).tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
        publishedAt,
      })
    }
  })

  return items
}

export async function getITNews(limit: number, forceUpdate = false) {
  const items = await withCache('news:it', CACHE_TTL, fetchITNews, forceUpdate)
  return items.slice(0, limit)
}
