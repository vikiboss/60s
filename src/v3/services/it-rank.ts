import { z } from '@hono/zod-openapi'
import { load } from 'cheerio'

import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'

const CACHE_TTL = 10 * 60 * 1000
const IT_RANK_SELECTORS = { day: '#d-1', week: '#d-2', month: '#d-3' } as const
const IT_RANK_LABELS = { day: '日榜', week: '周榜', month: '月榜' } as const
export type ITRankPeriod = keyof typeof IT_RANK_LABELS

export const ITRankItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  url: z.string(),
})

export const ITRankSchema = z.object({
  period: z.enum(['day', 'week', 'month']),
  label: z.string(),
  items: z.array(ITRankItemSchema),
})

async function fetchITRanks() {
  const html = await fetchText('https://www.ithome.com/')
  const $ = load(html)
  const wrap = $('#rank')

  const parseList = (selector: string) => {
    const items: Array<z.infer<typeof ITRankItemSchema>> = []

    wrap
      .find(selector)
      .find('li')
      .each((_, el) => {
        const anchor = $(el).find('a').first()
        const title = anchor.attr('title') || anchor.text().trim()
        const href = anchor.attr('href') || ''
        if (!title || !href) return

        items.push({
          rank: items.length + 1,
          title,
          url: href.startsWith('http') ? href : new URL(href, 'https://www.ithome.com/').href,
        })
      })

    return items
  }

  return Object.fromEntries(
    Object.entries(IT_RANK_SELECTORS).map(([type, selector]) => [type, parseList(selector)]),
  ) as Record<keyof typeof IT_RANK_SELECTORS, Array<z.infer<typeof ITRankItemSchema>>>
}

export async function getITRank(period: ITRankPeriod, forceUpdate = false) {
  const ranks = await withCache('news:it:rank', CACHE_TTL, fetchITRanks, forceUpdate)
  return { period, label: IT_RANK_LABELS[period], items: ranks[period] }
}
