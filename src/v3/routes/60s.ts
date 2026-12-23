import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { SolarDay } from 'tyme4ts'

import type { V3Env } from '../env.ts'
import { negotiateResponse } from '../lib/negotiate.ts'
import { withMeta } from '../lib/response.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const WEEK_DAYS = ['日', '一', '二', '三', '四', '五', '六'] as const
const CACHE_TTL = 30 * 60 * 1000

const NewsLinkSchema = z
  .object({
    title: z.string().openapi({ description: '新闻标题' }),
    link: z.string().openapi({ description: '新闻链接' }),
  })
  .openapi('SixtySecondsNewsLink')

const DailyNewsSchema = z
  .object({
    date: z.string().openapi({ description: '日期（YYYY-MM-DD）' }),
    news: z
      .array(z.union([z.string(), NewsLinkSchema]))
      .openapi({ description: '新闻列表；无链接时为字符串数组，有链接时包含 title 与 link' }),
    cover: z.string().openapi({ description: '封面图' }),
    tip: z.string().openapi({ description: '微语' }),
    image: z.string().openapi({ description: '图片版本地址' }),
    link: z.string().openapi({ description: '原文链接' }),
    dayOfWeek: z.string().openapi({ description: '星期' }),
    lunarDate: z.string().openapi({ description: '农历日期' }),
    created: z.string().openapi({ description: '创建时间（ISO 8601）' }),
    createdAt: z.number().int().openapi({ description: '创建时间戳（毫秒）' }),
    updated: z.string().openapi({ description: '更新时间（ISO 8601）' }),
    updatedAt: z.number().int().openapi({ description: '更新时间戳（毫秒）' }),
    apiUpdated: z.string().openapi({ description: '接口更新时间（ISO 8601）' }),
    apiUpdatedAt: z.number().int().openapi({ description: '接口更新时间戳（毫秒）' }),
  })
  .openapi('SixtySeconds')

const DailyNewsResponseSchema = z
  .object({
    data: DailyNewsSchema,
    meta: MetaSchema,
  })
  .openapi('SixtySecondsResponse')

const QuerySchema = z.object({
  date: z.iso.date().optional().openapi({ description: '日期（YYYY-MM-DD），不传则返回最近可用的数据' }),
  forceUpdate: z.stringbool().optional().default(false).openapi({ description: '是否忽略缓存强制更新，默认 false' }),
})

const route = createRoute({
  method: 'get',
  path: '/60s',
  summary: '每天 60 秒读懂世界',
  description: '获取每日 60s 新闻简报。通过 Accept 请求头选择 JSON、纯文本、Markdown 或 PNG 图片。',
  request: {
    query: QuerySchema,
  },
  responses: {
    200: {
      description: '每日 60s 数据',
      content: {
        'application/json': {
          schema: DailyNewsResponseSchema,
        },
        'text/plain': {
          schema: z.string(),
          example: '每天 60s 读懂世界（2026-12-22）\n\n1. 新闻标题\n\n【微语】微语内容',
        },
        'text/markdown': {
          schema: z.string(),
          example: '# 每天 60s 读懂世界\n\n> 2026-12-22 星期二 十一月初四',
        },
        'image/png': {
          schema: z.string().openapi({ format: 'binary' }),
        },
      },
    },
    400: {
      description: '参数校验失败',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    404: {
      description: '未找到对应日期的数据',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    406: {
      description: '不支持的响应类型',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    502: {
      description: '上游数据或图片获取失败',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
})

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

interface DailyNews {
  date: string
  news: (string | { title: string; link: string })[]
  cover: string
  tip: string
  image: string
  link: string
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

const cache = new Map<string, CacheEntry>()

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
      return item.link ? { title: item.title, link: item.link } : item.title
    }),
    cover: raw.cover,
    tip: raw.tip,
    image: raw.image,
    link: raw.link,
    dayOfWeek: getDayOfWeek(raw.date),
    lunarDate: getLunarDate(raw.date),
    created: dayjs(raw.created_at).tz(TZ_SHANGHAI).format(),
    createdAt: raw.created_at,
    updated: dayjs(raw.updated_at).tz(TZ_SHANGHAI).format(),
    updatedAt: raw.updated_at,
    apiUpdated: now.format(),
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

async function getDailyNews(date: string | undefined, forceUpdate: boolean): Promise<DailyNews> {
  const now = dayjs().tz(TZ_SHANGHAI)
  const dates = date ? [date] : [0, 1, 2].map((offset) => now.subtract(offset, 'day').format('YYYY-MM-DD'))

  if (!forceUpdate) {
    for (const candidate of dates) {
      const cached = cache.get(candidate)
      if (cached && Date.now() - cached.timestamp < CACHE_TTL) return cached.data
    }
  }

  for (const candidate of dates) {
    const raw = await fetchRaw(candidate)
    if (!raw) continue

    const data = normalizeNews(raw)
    cache.set(candidate, { data, timestamp: Date.now() })
    return data
  }

  throw new HTTPException(404, {
    message: date ? `未找到 ${date} 的 60s 数据` : '最近暂无 60s 数据',
  })
}

async function fetchImage(data: DailyNews): Promise<Uint8Array<ArrayBuffer>> {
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

export const sixtySecondsRouter = new OpenAPIHono<V3Env>()

sixtySecondsRouter.openapi(route, async (c) => {
  const { date, forceUpdate } = c.req.valid('query')
  const data = await getDailyNews(date, forceUpdate)

  return negotiateResponse(c, data, [
    {
      mediaType: 'application/json',
      render: (data, ctx) => JSON.stringify(withMeta(ctx, data), null, 2),
    },
    {
      mediaType: 'text/plain',
      render: (data) => {
        const news = data.news
          .map((item, index) => `${index + 1}. ${typeof item === 'string' ? item : item.title}`)
          .join('\n')
        const tip = data.tip ? `\n\n【微语】${data.tip}` : ''
        return `每天 60s 读懂世界（${data.date}）\n\n${news}${tip}`
      },
    },
    {
      mediaType: 'text/markdown',
      render: (data) => {
        const news = data.news
          .map((item, index) => {
            if (typeof item === 'string') return `${index + 1}. ${item}`
            return `${index + 1}. [${item.title}](${item.link})`
          })
          .join('\n')
        const tip = data.tip ? `\n\n---\n\n**【微语】** *${data.tip}*` : ''
        const image = data.image ? `\n\n![每天 60s 读懂世界](${data.image})` : ''
        return `# 每天 60s 读懂世界\n\n> ${data.date} ${data.dayOfWeek} ${data.lunarDate}\n\n${news}${tip}${image}`
      },
    },
    {
      mediaType: 'image/png',
      render: async (data) => fetchImage(data),
    },
  ])
})
