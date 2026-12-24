import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { load } from 'cheerio'
import { HTTPException } from 'hono/http-exception'
import { SolarDay } from 'tyme4ts'

import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchText, USER_AGENT } from '../lib/fetch.ts'
import { negotiateResponse } from '../lib/negotiate.ts'
import { respondJson } from '../lib/respond.ts'
import { withMeta } from '../lib/response.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const CACHE_TTL = 10 * 60 * 1000
const IT_RANK_SELECTORS = { day: '#d-1', week: '#d-2', month: '#d-3' } as const
const IT_RANK_LABELS = { day: '日榜', week: '周榜', month: '月榜' } as const
const HACKER_LABELS = { top: '热门文章', new: '最新文章', best: '最佳文章' } as const

const AINewsItemSchema = z.object({
  title: z.string(),
  detail: z.string(),
  url: z.string(),
  source: z.string(),
  date: z.string(),
})

const AINewsSchema = z.object({
  date: z.string(),
  news: z.array(AINewsItemSchema),
})

const ITNewsItemSchema = z.object({
  title: z.string(),
  description: z.string(),
  url: z.string(),
  publishedAt: z.string(),
})

const ITRankItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  url: z.string(),
})

const ITRankSchema = z.object({
  type: z.enum(['day', 'week', 'month']),
  label: z.string(),
  items: z.array(ITRankItemSchema),
})

const HackerNewsItemSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  url: z.string(),
  hnUrl: z.string(),
  score: z.number().int(),
  author: z.string(),
  comments: z.number().int(),
  createdAt: z.string(),
})

const successResponse = (dataSchema: z.ZodType, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: z.object({ data: dataSchema, meta: MetaSchema }),
    },
    'text/plain': { schema: z.string() },
    'text/markdown': { schema: z.string() },
  },
})

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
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
  const rawNews: Array<{ title: string; detail: string; url: string; source: string; date: string }> = []

  $('.news-date').each((_, dateEl) => {
    const $dateEl = $(dateEl)
    const dateText = $dateEl.text().trim()

    $dateEl.siblings('.news-item').each((__, itemEl) => {
      const $content = $(itemEl).find('.news-content')
      const title = $content.find('h2 a').text().trim()
      const href = $content.find('h2 a').attr('href') ?? ''
      const detail = $content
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
          detail,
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

async function fetchHackerNews(type: 'top' | 'new' | 'best', limit: number) {
  const ids = await fetchJson<number[]>(`https://hacker-news.firebaseio.com/v0/${type}stories.json`)
  const stories = await Promise.all(
    ids.slice(0, limit).map((id) => fetchJson<any>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)),
  )

  return stories
    .filter((story) => story?.type === 'story' && story?.title)
    .map((story) => {
      const hnUrl = `https://news.ycombinator.com/item?id=${story.id}`
      return {
        id: story.id,
        title: story.title,
        url: story.url || hnUrl,
        hnUrl,
        score: story.score ?? 0,
        author: story.by ?? '',
        comments: story.descendants ?? 0,
        createdAt: dayjs((story.time ?? 0) * 1000)
          .tz(TZ_SHANGHAI)
          .format(),
      }
    })
}

const aiNewsRoute = createRoute({
  method: 'get',
  path: '/ai-news',
  summary: 'AI 资讯快报',
  description: '获取每日 AI 资讯快报，支持指定日期或返回全部历史资讯。',
  request: {
    query: CacheQuerySchema.extend({
      date: z.iso.date().optional().openapi({ description: '日期（YYYY-MM-DD），默认昨天' }),
      all: z.stringbool().optional().default(false).openapi({ description: '是否返回全部历史资讯，默认 false' }),
    }),
  },
  responses: {
    200: successResponse(AINewsSchema, 'AI 资讯快报'),
    502: errorResponse('上游服务请求失败'),
  },
})

const itNewsRoute = createRoute({
  method: 'get',
  path: '/it-news',
  summary: 'IT 资讯',
  description: '获取 IT 之家最新资讯。',
  request: {
    query: CacheQuerySchema.extend({
      limit: z.coerce.number().int().min(1).max(50).default(20).openapi({ description: '返回条数，1-50，默认 20' }),
    }),
  },
  responses: {
    200: successResponse(z.array(ITNewsItemSchema), 'IT 资讯列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

const itRankRoute = createRoute({
  method: 'get',
  path: '/it-rank',
  summary: 'IT 之家排行榜',
  description: '获取 IT 之家日榜、周榜或月榜。',
  request: {
    query: CacheQuerySchema.extend({
      type: z.enum(['day', 'week', 'month']).default('day').openapi({ description: '榜单类型，默认 day' }),
    }),
  },
  responses: {
    200: successResponse(ITRankSchema, 'IT 之家排行榜'),
    502: errorResponse('上游服务请求失败'),
  },
})

const hackerNewsRoute = createRoute({
  method: 'get',
  path: '/hacker-news',
  summary: 'Hacker News',
  description: '获取 Hacker News 热门、最新或最佳文章。',
  request: {
    query: CacheQuerySchema.extend({
      type: z.enum(['top', 'new', 'best']).default('top').openapi({ description: '文章类型，默认 top' }),
      limit: z.coerce.number().int().min(1).max(35).default(10).openapi({ description: '返回条数，1-35，默认 10' }),
    }),
  },
  responses: {
    200: successResponse(z.array(HackerNewsItemSchema), 'Hacker News 文章列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

export const newsRouter = new OpenAPIHono<V3Env>()

newsRouter.openapi(aiNewsRoute, async (c) => {
  const { date, all, forceUpdate } = c.req.valid('query')
  const requestDate = date ?? dayjs().tz(TZ_SHANGHAI).subtract(1, 'day').format('YYYY-MM-DD')
  const data = await withCache(
    `news:ai:${all ? 'all' : requestDate}`,
    CACHE_TTL,
    () => fetchAINews(requestDate, all),
    forceUpdate,
  )

  return respondJson(c, data, {
    text: (value) =>
      `AI 资讯快报（${value.date}）\n\n${
        value.news.length
          ? value.news
              .map(
                (item, index) =>
                  `${index + 1}. ${item.title}\n\n${item.detail}（来自: ${item.source}）\n\n> 详情: ${item.url}`,
              )
              .join('\n\n')
          : '暂无 AI 资讯'
      }`,
    markdown: (value) =>
      `# AI 资讯快报\n\n> ${value.date}\n\n${
        value.news.length
          ? value.news
              .map(
                (item, index) =>
                  `### ${index + 1}. [${item.title}](${item.url})\n\n${item.detail}\n\n**来源**：${item.source}\n\n---\n`,
              )
              .join('\n')
          : '*暂无 AI 资讯*'
      }`,
  })
})

newsRouter.openapi(itNewsRoute, async (c) => {
  const { limit, forceUpdate } = c.req.valid('query')
  const items = await withCache('news:it', CACHE_TTL, fetchITNews, forceUpdate)
  const data = items.slice(0, limit)

  return respondJson(c, data, {
    text: (value) => `实时 IT 资讯\n\n${value.map((item, index) => `${index + 1}. ${item.title}`).join('\n')}`,
    markdown: (value) =>
      `# 实时 IT 资讯\n\n${value
        .map(
          (item, index) =>
            `### ${index + 1}. [${item.title}](${item.url})\n\n${item.description ? `${item.description}\n\n` : ''}**发布时间**：${item.publishedAt}\n\n---\n`,
        )
        .join('\n')}`,
  })
})

newsRouter.openapi(itRankRoute, async (c) => {
  const { type, forceUpdate } = c.req.valid('query')
  const ranks = await withCache('news:it:rank', CACHE_TTL, fetchITRanks, forceUpdate)
  const data = { type, label: IT_RANK_LABELS[type], items: ranks[type] }

  return respondJson(c, data, {
    text: (value) => `IT 之家${value.label}\n\n${value.items.map((item) => `${item.rank}. ${item.title}`).join('\n')}`,
    markdown: (value) =>
      `# IT 之家${value.label}\n\n${value.items.map((item) => `${item.rank}. [${item.title}](${item.url})`).join('\n\n')}`,
  })
})

newsRouter.openapi(hackerNewsRoute, async (c) => {
  const { type, limit, forceUpdate } = c.req.valid('query')
  const data = await withCache(
    `news:hacker:${type}:${limit}`,
    CACHE_TTL,
    () => fetchHackerNews(type, limit),
    forceUpdate,
  )
  const label = HACKER_LABELS[type]

  return respondJson(c, data, {
    text: (value) =>
      `Hacker News（${label}）\n\n${value
        .map((item) => `${item.title}\n${item.score} points by ${item.author}\n${item.url}\n${item.createdAt}`)
        .join('\n\n')}`,
    markdown: (value) =>
      `# Hacker News - ${label}\n\n${value
        .map(
          (item, index) =>
            `### ${index + 1}. [${item.title}](${item.url})\n\n**${item.score}** points by **${item.author}** · ${item.createdAt} · [${item.comments} comments](${item.hnUrl})\n\n---\n`,
        )
        .join('\n')}`,
  })
})

const WEEK_DAYS = ['日', '一', '二', '三', '四', '五', '六'] as const
const SIXTY_SECONDS_CACHE_TTL = 30 * 60 * 1000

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

const SixtySecondsQuerySchema = z.object({
  date: z.iso.date().optional().openapi({ description: '日期（YYYY-MM-DD），不传则返回最近可用的数据' }),
  forceUpdate: z.stringbool().optional().default(false).openapi({ description: '是否忽略缓存强制更新，默认 false' }),
})

const sixtySecondsRoute = createRoute({
  method: 'get',
  path: '/60s',
  summary: '每天 60 秒读懂世界',
  description: '获取每日 60s 新闻简报。通过 Accept 请求头选择 JSON、纯文本、Markdown 或 PNG 图片。',
  request: {
    query: SixtySecondsQuerySchema,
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

newsRouter.openapi(sixtySecondsRoute, async (c) => {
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

const RSS_DAYS = 7

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const sixtySecondsRssRoute = createRoute({
  method: 'get',
  path: '/60s/rss',
  summary: '每天 60s 读懂世界 RSS',
  description: '获取最近 7 天的 60s 每日简报 RSS 订阅源。',
  request: { query: CacheQuerySchema },
  responses: {
    200: {
      description: 'RSS 订阅源',
      content: { 'application/xml': { schema: z.string() } },
    },
  },
})

function buildSixtySecondsRss(items: DailyNews[], selfUrl: string): string {
  const now = dayjs().tz(TZ_SHANGHAI)
  const buildDate = now.format('ddd, DD MMM YYYY HH:mm:ss ZZ')

  const itemsXml = items
    .map((item) => {
      const link = `https://60s-static.viki.moe?date=${item.date}`
      const pubDate = dayjs(item.date).tz(TZ_SHANGHAI).format('ddd, DD MMM YYYY 00:00:00 ZZ')
      const newsHtml = item.news
        .map((entry, index) => {
          const newsItem = typeof entry === 'string' ? { title: entry, link: '' } : entry
          const text = `${index + 1}. ${escapeXml(newsItem.title)}`
          if (newsItem.link) {
            return `<p>${text}<br/><a href="${escapeXml(newsItem.link)}" target="_blank">🔗 ${escapeXml(newsItem.link)}</a></p>`
          }
          return `<p>${text}</p>`
        })
        .join('\n')
      const tipHtml = item.tip ? `<h3>💬 微语</h3><p>${escapeXml(item.tip)}</p>` : ''
      const imageHtml = item.image
        ? `<h3>📷 图片版本</h3><img src="${escapeXml(item.image)}" alt="每天 60s 读懂世界" style="max-width: 100%; height: auto;"/>`
        : ''
      const footerHtml = `<hr/><p>图片版本可以复制并分享给你的好朋友。访问 <a href="${link}" target="_blank">项目页面</a> 获取更多信息。本 RSS 订阅由开源项目 <a href="https://github.com/vikiboss/60s" target="_blank">vikiboss/60s</a> 提供数据支持。</p>`
      const description = `<![CDATA[
<p>早上好，今天是 ${escapeXml(dayjs(item.date).tz(TZ_SHANGHAI).format('YYYY 年 M 月 D 日'))}，${escapeXml(item.dayOfWeek)}，农历${escapeXml(item.lunarDate)}。</p>
${newsHtml}
${tipHtml}
${imageHtml}
${footerHtml}
]]>`

      return `    <item>
      <title>📅 ${item.date} ${escapeXml(item.dayOfWeek)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${description}</description>
    </item>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>每天 60s 读懂世界</title>
    <link>https://60s-static.viki.moe</link>
    <description>每天 60 秒，一图一文，读懂世界大事！</description>
    <language>zh-CN</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml"/>
    <image>
      <url>https://image.viki.moe/share/60s.png</url>
      <title>每天 60s 读懂世界</title>
      <link>https://60s-static.viki.moe</link>
    </image>
${itemsXml}
  </channel>
</rss>`
}

newsRouter.openapi(sixtySecondsRssRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const now = dayjs().tz(TZ_SHANGHAI)
  const dates = Array.from({ length: RSS_DAYS }, (_, index) => now.subtract(index, 'day').format('YYYY-MM-DD'))
  const items = (
    await Promise.all(dates.map((date) => getDailyNews(date, forceUpdate).catch(() => null)))
  ).filter((item): item is DailyNews => item !== null)
  const selfUrl = new URL('/v3/60s/rss', c.req.url).href

  return c.body(buildSixtySecondsRss(items, selfUrl), 200, {
    'Content-Type': 'application/xml; charset=utf-8',
  })
})
