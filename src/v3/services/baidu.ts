import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'

export const BaiduBoardSchema = z.enum(['hot', 'tv'])

export type BaiduBoard = z.infer<typeof BaiduBoardSchema>

export const BaiduItemSchema = z
  .object({
    title: z.string(),
    description: z.string(),
    cover: z.string(),
    url: z.string(),
  })
  .openapi('BaiduItem')

async function fetchBaiduBoard(tab: 'realtime' | 'teleplay') {
  const html = await fetchText(`https://top.baidu.com/board?tab=${tab}`)
  const raw = html.match(/<!--s-data:(.*?)-->/s)?.[1] ?? '{}'
  return JSON.parse(raw.replace(/\\-/g, '-'))?.data?.cards?.[0]?.content ?? []
}

async function fetchBaiduHot(type: BaiduBoard) {
  const data: any[] = await fetchBaiduBoard(type === 'hot' ? 'realtime' : 'teleplay')

  if (type === 'tv') {
    return data.map((item) => {
      const url = new URL(String(item.url ?? ''), 'https://www.baidu.com')
      url.searchParams.delete('fr')

      return {
        title: String(item.word ?? ''),
        description: String(item.desc ?? ''),
        cover: item.img || '',
        url: url.href,
      }
    })
  }

  return data
    .filter((item) => !item.isTop)
    .map((item) => {
      const title = String(item.word ?? '')
      return {
        title,
        description: item.desc ?? '',
        cover: item.img || '',
        url: `https://www.baidu.com/s?wd=${encodeURIComponent(title)}`,
      }
    })
}

export function getBaiduHot(type: BaiduBoard, forceUpdate = false) {
  return withCache(`hot:baidu:${type}`, HOT_CACHE_TTL, () => fetchBaiduHot(type), forceUpdate)
}
