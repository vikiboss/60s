import { load } from 'cheerio'

import { fetchText } from './fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from './time.ts'

export const HOT_CACHE_TTL = 10 * 60 * 1000

export function formatTimestamp(ts: number): string {
  return ts ? dayjs(ts).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : ''
}

export function formatScore(score: number): string {
  return score >= 10000 ? `${Math.round(score / 100) / 100}w` : String(score)
}

export async function fetchTopHub(nodeId: string) {
  const html = await fetchText(`https://tophub.today/n/${nodeId}`)
  const $ = load(html)

  return $('table.table tbody tr')
    .toArray()
    .map((el, index) => {
      const row = $(el)
      const link = row.find('td').eq(1).find('a').first()
      return {
        rank: index + 1,
        title: link.text().trim(),
        url: link.attr('href') || '',
        score: row.find('td.ws').first().text().trim(),
      }
    })
    .filter((item) => item.title)
}
