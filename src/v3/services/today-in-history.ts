import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 6 * 60 * 60 * 1000

export const HistoryItemSchema = z.object({
  title: z.string(),
  year: z.string(),
  type: z.string(),
  description: z.string(),
  link: z.string(),
})

export const HistorySchema = z.object({
  date: z.string(),
  month: z.number().int(),
  day: z.number().int(),
  items: z.array(HistoryItemSchema),
})

function cleanText(text: string): string {
  return String(text ?? '')
    .replace(/<.*?>/g, '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
}

export async function getTodayInHistory(date: string | undefined, forceUpdate = false) {
  const now = dayjs(date ? `${date}T00:00:00+08:00` : undefined).tz(TZ_SHANGHAI)
  const month = now.format('MM')
  const todayField = now.format('MMDD')

  const monthEvents = await withCache(
    `history:month:${month}`,
    CACHE_TTL,
    () => fetchJson<any>(`https://baike.baidu.com/cms/home/eventsOnHistory/${month}.json`),
    forceUpdate,
  )
  const todayEvents: any[] = monthEvents?.[month]?.[todayField] ?? []

  const items = todayEvents
    .map((event) => {
      let description = cleanText(event.desc)
      if (description && !description.endsWith('.') && !description.endsWith('。')) description += '...'

      return {
        title: cleanText(event.title),
        year: String(event.year ?? ''),
        type: String(event.type ?? 'event'),
        description,
        link: String(event.link ?? ''),
      }
    })
    .toSorted((a, b) => Number(a.year) - Number(b.year))

  return { date: now.format('YYYY-MM-DD'), month: now.month() + 1, day: now.date(), items }
}
