import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const BingSchema = z.object({
  title: z.string(),
  headline: z.string(),
  description: z.string(),
  mainText: z.string(),
  cover: z.string(),
  cover4k: z.string(),
  copyright: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

type BingInfo = z.infer<typeof BingSchema>

const MARKET = 'zh-CN'
const BING_HOSTS = ['www.bing.com', 'cn.bing.com', 'global.bing.com']

function toAbsoluteUrl(path: string) {
  return path ? new URL(path, 'https://www.bing.com').toString() : ''
}

function getBingImageUrl(url: string, size: '1920x1080' | 'UHD') {
  if (!url) return ''
  const id = (new URL(url, 'https://www.bing.com').searchParams.get('id') || '').replace(/_\d+x\d+\.\w+$/, '')
  return id ? `https://www.bing.com/th?id=${id}_${size}.jpg` : ''
}

async function fetchFromModel(): Promise<BingInfo | null> {
  for (const host of BING_HOSTS) {
    try {
      const body = await fetchJson<any>(`https://${host}/hp/api/model?mkt=${MARKET}`)
      const content = body?.MediaContents?.[0]?.ImageContent
      const wallpaper = toAbsoluteUrl(String(content?.Image?.Wallpaper || content?.Image?.Url || ''))
      if (!content || !wallpaper) continue

      const cover = getBingImageUrl(wallpaper, '1920x1080')
      const cover4k = getBingImageUrl(wallpaper, 'UHD')
      if (!cover || !cover4k) continue

      const now = dayjs().tz(TZ_SHANGHAI)
      return {
        title: String(content.Title ?? ''),
        headline: String(content.Headline ?? ''),
        description: String(content.Description ?? ''),
        mainText: String(content.QuickFact?.MainText ?? ''),
        cover,
        cover4k,
        copyright: String(content.Copyright ?? ''),
        updated: now.format(DATETIME_FORMAT),
        updatedAt: now.valueOf(),
      }
    } catch {
      // 尝试备用接口
    }
  }

  return null
}

async function fetchFromArchive(): Promise<BingInfo | null> {
  for (const host of BING_HOSTS) {
    try {
      const body = await fetchJson<any>(`https://${host}/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=${MARKET}`)
      const image = body?.images?.[0]
      const rawUrl = image?.url || image?.urlbase
      if (!image || !rawUrl) continue

      const imageUrl = toAbsoluteUrl(rawUrl)
      const cover = getBingImageUrl(imageUrl, '1920x1080')
      const cover4k = getBingImageUrl(imageUrl, 'UHD')
      if (!cover || !cover4k) continue

      const title = String(image.title ?? '')
      const now = dayjs().tz(TZ_SHANGHAI)
      return {
        title,
        headline: title,
        description: title,
        mainText: title,
        cover,
        cover4k,
        copyright: String(image.copyright ?? ''),
        updated: now.format(DATETIME_FORMAT),
        updatedAt: now.valueOf(),
      }
    } catch {
      // 尝试备用接口
    }
  }

  return null
}

async function fetchBing() {
  const data = (await fetchFromModel()) ?? (await fetchFromArchive())
  if (!data) throw new HTTPException(502, { message: '获取必应壁纸失败' })
  return data
}

export function getBing(forceUpdate = false) {
  return withCache('bing', 60 * 60 * 1000, fetchBing, forceUpdate)
}
