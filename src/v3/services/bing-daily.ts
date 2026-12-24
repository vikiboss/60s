import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchText } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const BingDailySchema = z.object({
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

function getBingImageUrl(url: string, size: '1920x1080' | 'UHD') {
  const id = (new URL(url).searchParams.get('id') || '').replace(/_\d+x\d+\.jpg$/, '')
  return `https://bing.com/th?id=${id}_${size}.jpg`
}

async function fetchBingDaily() {
  const headers = {
    'X-Real-IP': '157.255.219.143',
    'X-Forwarded-For': '157.255.219.143',
  }

  const html = await fetchText('https://global.bing.com/?setmkt=zh-cn', { headers })
  const modelJson = /var\s*_model\s*=\s*([^;]+);/.exec(html)?.[1] || '{}'
  const images = JSON.parse(modelJson)?.MediaContents ?? []
  const now = dayjs().tz(TZ_SHANGHAI)

  if (!images.length) {
    const fallback = await fetchJson<any>(
      'https://global.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&setmkt=zh-cn',
      { headers },
    )
    const image = fallback?.images?.[0]

    if (!image) throw new HTTPException(502, { message: '获取必应壁纸失败' })

    const url = image.url ? `https://bing.com${image.url}` : ''

    return {
      title: String(image.title ?? ''),
      headline: String(image.title ?? ''),
      description: String(image.title ?? ''),
      mainText: String(image.title ?? ''),
      cover: url ? getBingImageUrl(url, '1920x1080') : '',
      cover4k: url ? getBingImageUrl(url, 'UHD') : '',
      copyright: String(image.copyright ?? ''),
      updated: now.format(DATETIME_FORMAT),
      updatedAt: now.valueOf(),
    }
  }

  const content = images[0]?.ImageContent ?? {}
  const wallpaper = content.Image?.Wallpaper ? `https://bing.com${content.Image.Wallpaper}` : ''

  return {
    title: String(content.Title ?? ''),
    headline: String(content.Headline ?? ''),
    description: String(content.Description ?? ''),
    mainText: String(content.QuickFact?.MainText ?? ''),
    cover: wallpaper ? getBingImageUrl(wallpaper, '1920x1080') : '',
    cover4k: wallpaper ? getBingImageUrl(wallpaper, 'UHD') : '',
    copyright: String(content.Copyright ?? ''),
    updated: now.format(DATETIME_FORMAT),
    updatedAt: now.valueOf(),
  }
}

export function getBingDaily(forceUpdate = false) {
  return withCache('bing:daily', 60 * 60 * 1000, fetchBingDaily, forceUpdate)
}
