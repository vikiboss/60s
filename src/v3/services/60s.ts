import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { SolarDay } from 'tyme4ts'

import { USER_AGENT } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { MetaSchema } from '../schemas/common.ts'

const WEEK_DAYS = ['日', '一', '二', '三', '四', '五', '六'] as const
const SIXTY_SECONDS_CACHE_TTL = 30 * 60 * 1000

const NewsLinkSchema = z
  .object({
    title: z.string().openapi({ description: '新闻标题' }),
    url: z.string().openapi({ description: '新闻链接' }),
  })
  .openapi('SixtySecondsNewsLink')

export const DailyNewsSchema = z
  .object({
    date: z.string().openapi({ description: '日期（YYYY-MM-DD）' }),
    news: z
      .array(z.union([z.string(), NewsLinkSchema]))
      .openapi({ description: '新闻列表；无链接时为字符串数组，有链接时包含 title 与 url' }),
    cover: z.string().openapi({ description: '封面图' }),
    tip: z.string().openapi({ description: '微语' }),
    image: z.string().openapi({ description: '图片版本地址' }),
    url: z.string().openapi({ description: '原文链接' }),
    dayOfWeek: z.string().openapi({ description: '星期' }),
    lunarDate: z.string().openapi({ description: '农历日期' }),
    created: z.string().openapi({ description: '创建时间（YYYY-MM-DD HH:mm:ss，上海时间）' }),
    createdAt: z.number().int().openapi({ description: '创建时间戳（毫秒）' }),
    updated: z.string().openapi({ description: '更新时间（YYYY-MM-DD HH:mm:ss，上海时间）' }),
    updatedAt: z.number().int().openapi({ description: '更新时间戳（毫秒）' }),
    apiUpdated: z.string().openapi({ description: '接口更新时间（YYYY-MM-DD HH:mm:ss，上海时间）' }),
    apiUpdatedAt: z.number().int().openapi({ description: '接口更新时间戳（毫秒）' }),
  })
  .openapi('SixtySeconds')

export const DailyNewsResponseSchema = z
  .object({
    data: DailyNewsSchema,
    meta: MetaSchema,
  })
  .openapi('SixtySecondsResponse')

interface RawNewsItem {
  title: string
  link?: string
}

interface RawDailyNews {
  date: string
  news: (string | RawNewsItem)[]
  cover: string
  tip: string
  image: string
  link: string
  created: string
  created_at: number
  updated: string
  updated_at: number
}

export interface DailyNews {
  date: string
  news: (string | { title: string; url: string })[]
  cover: string
  tip: string
  image: string
  url: string
  dayOfWeek: string
  lunarDate: string
  created: string
  createdAt: number
  updated: string
  updatedAt: number
  apiUpdated: string
  apiUpdatedAt: number
}

interface CacheEntry {
  data: DailyNews
  timestamp: number
}

const sixtySecondsCache = new Map<string, CacheEntry>()

function getDayOfWeek(date: string): string {
  const day = dayjs(`${date}T00:00:00+08:00`).day()
  return `星期${WEEK_DAYS[day]}`
}

function getLunarDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  return SolarDay.fromYmd(year, month, day).getLunarDay().toString().replace('农历', '')
}

function normalizeNews(raw: RawDailyNews): DailyNews {
  const now = dayjs().tz(TZ_SHANGHAI)

  return {
    date: raw.date,
    news: raw.news.map((item) => {
      if (typeof item === 'string') return item
      return item.link ? { title: item.title, url: item.link } : item.title
    }),
    cover: raw.cover,
    tip: raw.tip,
    image: raw.image,
    url: raw.link,
    dayOfWeek: getDayOfWeek(raw.date),
    lunarDate: getLunarDate(raw.date),
    created: dayjs(raw.created_at).tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
    createdAt: raw.created_at,
    updated: dayjs(raw.updated_at).tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
    updatedAt: raw.updated_at,
    apiUpdated: now.format(DATETIME_FORMAT),
    apiUpdatedAt: now.valueOf(),
  }
}

async function fetchRaw(date: string): Promise<RawDailyNews | null> {
  const urls = [
    `https://cdn.jsdmirror.com/gh/vikiboss/60s-static-host@main/static/60s/${date}.json`,
    `https://raw.githubusercontent.com/vikiboss/60s-static-host/main/static/60s/${date}.json`,
    `https://60s-static.viki.moe/60s/${date}.json`,
  ]

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(3000),
      })

      if (!response.ok) continue

      const data = (await response.json()) as RawDailyNews
      if (data?.news?.length) return data
    } catch {
      // 尝试下一个数据源
    }
  }

  return null
}

export async function getDailyNews(date: string | undefined, forceUpdate: boolean): Promise<DailyNews> {
  const now = dayjs().tz(TZ_SHANGHAI)
  const dates = date ? [date] : [0, 1, 2].map((offset) => now.subtract(offset, 'day').format('YYYY-MM-DD'))

  if (!forceUpdate) {
    for (const candidate of dates) {
      const cached = sixtySecondsCache.get(candidate)
      if (cached && Date.now() - cached.timestamp < SIXTY_SECONDS_CACHE_TTL) return cached.data
    }
  }

  for (const candidate of dates) {
    const raw = await fetchRaw(candidate)
    if (!raw) continue

    const data = normalizeNews(raw)
    sixtySecondsCache.set(candidate, { data, timestamp: Date.now() })
    return data
  }

  throw new HTTPException(404, {
    message: date ? `未找到 ${date} 的 60s 数据` : '最近暂无 60s 数据',
  })
}

export async function fetchImage(data: DailyNews): Promise<Uint8Array<ArrayBuffer>> {
  const urls = [data.image, `https://cdn.jsdmirror.com/gh/vikiboss/60s-static-host@main/static/images/${data.date}.png`]

  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(8000),
      })

      if (response.ok) return new Uint8Array(await response.arrayBuffer())
    } catch {
      // 尝试备用地址
    }
  }

  throw new HTTPException(502, { message: '60s 图片获取失败' })
}
