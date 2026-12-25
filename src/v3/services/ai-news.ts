import { z } from '@hono/zod-openapi'
import { load } from 'cheerio'

import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 10 * 60 * 1000

export const AINewsItemSchema = z.object({
  title: z.string(),
  description: z.string(),
  url: z.string(),
  source: z.string(),
  date: z.string(),
})

export const AINewsSchema = z.object({
  date: z.string(),
  news: z.array(AINewsItemSchema),
})

function normalizeDateText(dateText: string, requestDate: string): string {
  if (!dateText) return requestDate

  const match = dateText.match(/(\d+)月(\d+)[日·]/)
  if (!match) return requestDate

  const month = match[1].padStart(2, '0')
  const day = match[2].padStart(2, '0')
  const yearMatch = requestDate.match(/^(\d{4})-/)
  const year = yearMatch?.[1] ?? dayjs().tz(TZ_SHANGHAI).format('YYYY')

  return `${year}-${month}-${day}`
}

async function fetchAINews(requestDate: string, all: boolean) {
  const html = await fetchText('https://ai-bot.cn/daily-ai-news/')
  const $ = load(html)
  const rawNews: Array<{ title: string; description: string; url: string; source: string; date: string }> = []

  $('.news-date').each((_, dateEl) => {
    const $dateEl = $(dateEl)
    const dateText = $dateEl.text().trim()

    $dateEl.siblings('.news-item').each((__, itemEl) => {
      const $content = $(itemEl).find('.news-content')
      const title = $content.find('h2 a').text().trim()
      const href = $content.find('h2 a').attr('href') ?? ''
      const description = $content
        .find('p.text-muted')
        .contents()
        .filter(function () {
          return this.type === 'text'
        })
        .text()
        .trim()
      const source = $content.find('.news-time').text().replace('来源：', '').trim()

      if (title) {
        rawNews.push({
          title,
          description,
          url: href.startsWith('http') ? href : `https://ai-bot.cn${href}`,
          source,
          date: normalizeDateText(dateText, all ? dayjs().tz(TZ_SHANGHAI).format('YYYY-MM-DD') : requestDate),
        })
      }
    })
  })

  return {
    date: all ? 'all' : requestDate,
    news: all ? rawNews : rawNews.filter((item) => item.date === requestDate),
  }
}

export function getAINews(date: string | undefined, all: boolean, forceUpdate = false) {
  const requestDate = date ?? dayjs().tz(TZ_SHANGHAI).subtract(1, 'day').format('YYYY-MM-DD')
  return withCache(`news:ai:${all ? 'all' : requestDate}`, CACHE_TTL, () => fetchAINews(requestDate, all), forceUpdate)
}
