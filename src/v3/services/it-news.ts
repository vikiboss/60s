import { z } from '@hono/zod-openapi'
import { load } from 'cheerio'

import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 10 * 60 * 1000

export const ITNewsItemSchema = z.object({
  title: z.string(),
  description: z.string(),
  url: z.string(),
  publishedAt: z.string(),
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
    const timestamp = pubDate ? new Date(pubDate).getTime() : Date.now()

    if (title && url) {
      items.push({
        title,
        description: description.length >= 360 ? `${description.slice(0, 360)}...` : description,
        url,
        publishedAt: dayjs(timestamp).tz(TZ_SHANGHAI).format(),
      })
    }
  })

  return items
}

export async function getITNews(limit: number, forceUpdate = false) {
  const items = await withCache('news:it', CACHE_TTL, fetchITNews, forceUpdate)
  return items.slice(0, limit)
}
