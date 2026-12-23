import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import events from '../data/olympics/events.json' with { type: 'json' }
import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { USER_AGENT } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const OlympicEventSchema = z.object({
  id: z.string(),
  year: z.string(),
  name: z.string(),
  season: z.enum(['winter', 'summer']),
  seasonLabel: z.string(),
  logo: z.string(),
  url: z.string(),
})

const route = createRoute({
  method: 'get',
  path: '/olympics/events',
  summary: '奥运会赛事列表',
  description: '获取历届夏季和冬季奥运会赛事列表。',
  responses: {
    200: {
      description: '奥运会赛事列表',
      content: {
        'application/json': {
          schema: z.object({ data: z.array(OlympicEventSchema), meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    502: {
      description: '数据获取失败',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
})

const data = events
  .filter((event) => event.season === 'Winter' || event.season === 'Summer')
  .map((event) => ({
    id: event.slug,
    year: event.year,
    name: event.title,
    season: event.season === 'Winter' ? ('winter' as const) : ('summer' as const),
    seasonLabel: event.season === 'Winter' ? '冬季' : '夏季',
    logo: event.imageurl,
    url: event.url,
  }))

const ONGOING_EVENT_CODE = 'wmr-owg2026'
const ONGOING_EVENT = {
  eventId: 'milano-cortina-2026',
  eventName: '2026年米兰科尔蒂纳冬奥会',
  startDate: '2026-02-06',
  endDate: '2026-02-22',
}

const CountryMedalSchema = z.object({
  rank: z.number().int(),
  code: z.string(),
  country: z.string(),
  gold: z.number().int(),
  silver: z.number().int(),
  bronze: z.number().int(),
  total: z.number().int(),
  flag: z.string(),
})

const MedalsSchema = z.object({
  eventId: z.string(),
  eventName: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
  list: z.array(CountryMedalSchema),
})

const medalsRoute = createRoute({
  method: 'get',
  path: '/olympics/medals',
  summary: '奥运会奖牌榜',
  description: '获取当前或指定届奥运会的奖牌榜。',
  request: {
    query: CacheQuerySchema.extend({
      id: z.string().trim().optional().openapi({ description: '奥运赛事 ID（如 milano-cortina-2026），默认当前赛事' }),
    }),
  },
  responses: {
    200: {
      description: '奥运会奖牌榜',
      content: {
        'application/json': { schema: z.object({ data: MedalsSchema, meta: MetaSchema }) },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    404: { description: '赛事数据不存在', content: { 'application/json': { schema: ErrorSchema } } },
    502: { description: '奖牌榜获取失败', content: { 'application/json': { schema: ErrorSchema } } },
  },
})

async function fetchOngoingMedals() {
  let response: Response
  try {
    response = await fetch(
      `https://proxy.viki.moe/${ONGOING_EVENT_CODE}/competition/api/CHI/medals?proxy-host=www.olympics.com`,
      {
        headers: { referer: 'https://www.olympics.com/', 'User-Agent': USER_AGENT },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      },
    )
  } catch (error: any) {
    throw new HTTPException(502, { message: `获取奖牌榜数据失败: ${error?.message || '网络错误'}` })
  }

  if (!response.ok) {
    throw new HTTPException(502, { message: `获取奖牌榜数据失败: ${response.status} ${response.statusText}` })
  }

  const apiData: any = await response.json()
  if (!apiData?.medalStandings?.medalsTable) {
    throw new HTTPException(502, { message: '奖牌榜数据格式错误' })
  }

  const list = apiData.medalStandings.medalsTable
    .map((entry: any) => {
      const medals = entry.medalsNumber?.find((m: any) => m.type === 'Total') || {
        gold: 0,
        silver: 0,
        bronze: 0,
        total: 0,
      }
      return {
        rank: 0,
        code: entry.organisation,
        country: entry.description,
        gold: medals.gold,
        silver: medals.silver,
        bronze: medals.bronze,
        total: medals.total,
        flag: `https://gstatic.olympics.com/s3/noc/oly/3x2/${entry.organisation}.png`,
      }
    })
    .toSorted((a: any, b: any) => {
      if (a.gold !== b.gold) return b.gold - a.gold
      if (a.silver !== b.silver) return b.silver - a.silver
      if (a.bronze !== b.bronze) return b.bronze - a.bronze
      return a.country.localeCompare(b.country, 'zh-CN')
    })
    .map((item: any, index: number) => ({ ...item, rank: index + 1 }))

  const now = dayjs().tz(TZ_SHANGHAI)
  return {
    ...ONGOING_EVENT,
    updated: now.format('YYYY-MM-DD HH:mm:ss'),
    updatedAt: now.valueOf(),
    list,
  }
}

async function fetchHistoryMedals(id: string) {
  let exchangeResponse: Response
  try {
    exchangeResponse = await fetch('https://bff-api.olympics.com/bff/api/session/exchange', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'User-Agent': USER_AGENT,
        Referer: 'https://www.olympics.com/',
      },
      body: JSON.stringify({ tid: 'sed' }),
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    })
  } catch (error: any) {
    throw new HTTPException(502, { message: `获取赛事数据失败: ${error?.message || '网络错误'}` })
  }

  const setCookies =
    typeof exchangeResponse.headers.getSetCookie === 'function'
      ? exchangeResponse.headers.getSetCookie()
      : [exchangeResponse.headers.get('set-cookie') || '']
  const cookie = setCookies
    .map((item) => item.split(';')[0].trim())
    .filter((item) => /^__sdw-bff=.+/.test(item))
    .join('; ')

  const headers = {
    'User-Agent': USER_AGENT,
    Referer: `https://www.olympics.com/zh/olympic-games/${id}/medals`,
    cookie,
  }

  const response = await fetch(
    `https://bff-api.olympics.com/bff/api/usdm/v1/competitions/${encodeURIComponent(id)}?languageCode=ZH`,
    { headers, signal: AbortSignal.timeout(8000) },
  )
  if (response.status === 204 || response.status === 404) {
    throw new HTTPException(404, { message: `暂无 ID 为 ${id} 的奥运赛事数据` })
  }
  if (!response.ok) throw new HTTPException(502, { message: `获取赛事数据失败: ${response.status}` })

  const eventData: any = await response.json()
  const eventId = eventData?.data?.id
  const eventSlug = eventData?.data?.slug
  if (!eventId || !eventSlug) throw new HTTPException(502, { message: '赛事数据格式错误' })

  const medalsResponse = await fetch(
    `https://bff-api.olympics.com/bff/api/usdm/v1/competitions/${encodeURIComponent(eventId)}/awards/noc?languageCode=ZH`,
    { headers, signal: AbortSignal.timeout(8000) },
  )
  if (!medalsResponse.ok) {
    throw new HTTPException(502, { message: `获取奖牌榜数据失败: ${medalsResponse.status}` })
  }

  const medalsData: any = await medalsResponse.json()
  const list = (medalsData?.data ?? [])
    .toSorted(
      (a: any, b: any) =>
        b.total - a.total ||
        b.golden - a.golden ||
        b.silver - a.silver ||
        b.bronze - a.bronze ||
        String(a.organisation?.country || '').localeCompare(String(b.organisation?.country || ''), 'zh-CN'),
    )
    .map((item: any, index: number) => {
      const code = String(item.organisation?.code || '').split('$')[1] || String(item.organisation?.code || '')
      return {
        rank: index + 1,
        code,
        country: item.organisation?.name || '',
        gold: item.golden,
        silver: item.silver,
        bronze: item.bronze,
        total: item.total,
        flag: `https://gstatic.olympics.com/s3/noc/oly/3x2/${code}.png`,
      }
    })

  const now = dayjs().tz(TZ_SHANGHAI)
  return {
    eventId: eventSlug,
    eventName: events.find((event) => event.slug === eventSlug)?.title || eventData.data.title || '-',
    startDate: eventData.data.startDate,
    endDate: eventData.data.finishDate,
    updated: now.format('YYYY-MM-DD HH:mm:ss'),
    updatedAt: now.valueOf(),
    list,
  }
}

export const olympicsRouter = new OpenAPIHono<V3Env>()

olympicsRouter.openapi(route, async (c) =>
  respondJson(c, data, {
    text: (items) =>
      `奥运会赛事列表\n\n${items
        .map((item) => `${item.year} ${item.name}（${item.seasonLabel}奥运会）\n${item.url}`)
        .join('\n\n')}`,
    markdown: (items) =>
      `# 奥运会赛事列表\n\n${items
        .map((item) => `- [${item.name}](${item.url}) — ${item.year} ${item.seasonLabel}奥运会`)
        .join('\n')}`,
  }),
)

olympicsRouter.openapi(medalsRoute, async (c) => {
  const { id, forceUpdate } = c.req.valid('query')
  const isOngoing = !id || id === ONGOING_EVENT.eventId
  const data = await withCache(
    `olympics:medals:${isOngoing ? ONGOING_EVENT.eventId : id}`,
    60 * 1000,
    () =>
      isOngoing ? fetchOngoingMedals().catch(() => fetchHistoryMedals(ONGOING_EVENT.eventId)) : fetchHistoryMedals(id),
    forceUpdate,
  )

  return respondJson(c, data, {
    text: (value) =>
      `${value.eventName}\n更新时间: ${value.updated}\n\n${value.list
        .map(
          (item) => `${item.rank}. ${item.country} 金${item.gold} 银${item.silver} 铜${item.bronze} 共 ${item.total}`,
        )
        .join('\n')}`,
    markdown: (value) =>
      `# 奥运会奖牌榜\n\n**奥运赛事**: ${value.eventName}\n**更新时间**: ${value.updated}\n\n| 排名 | 国家/地区 | 金牌 | 银牌 | 铜牌 | 总计 |\n|------|----------|------|------|------|------|\n${value.list
        .map(
          (item) =>
            `| ${item.rank} | ${item.country} | ${item.gold} | ${item.silver} | ${item.bronze} | ${item.total} |`,
        )
        .join('\n')}`,
  })
})
