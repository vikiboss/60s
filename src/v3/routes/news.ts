import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { load } from 'cheerio'

import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchText } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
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
  path: '/news/ai',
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
  path: '/news/it',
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
  path: '/news/it/rank',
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
  path: '/news/hacker',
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
