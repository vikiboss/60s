import crypto from 'node:crypto'
import { Buffer } from 'node:buffer'
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { create } from 'fontkit'

import numCommandsMap from '../data/maoyan-num-commands.json' with { type: 'json' }
import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchText, fetchWithTimeout, USER_AGENT } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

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

const GlobalBoxOfficeItemSchema = z.object({
  rank: z.number().int(),
  maoyanId: z.number().int(),
  movieName: z.string(),
  releaseYear: z.string(),
  boxOffice: z.number(),
  boxOfficeDesc: z.string(),
})

const GlobalBoxOfficeSchema = z.object({
  list: z.array(GlobalBoxOfficeItemSchema),
  tip: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const RealtimeMovieItemSchema = z.object({
  movieId: z.number().int(),
  movieName: z.string(),
  releaseInfo: z.string(),
  boxOffice: z.string(),
  boxOfficeUnit: z.string(),
  boxOfficeDesc: z.string(),
  boxOfficeRate: z.string(),
  splitBoxOffice: z.string(),
  splitBoxOfficeUnit: z.string(),
  splitBoxOfficeDesc: z.string(),
  splitBoxOfficeRate: z.string(),
  showCount: z.number().int(),
  showCountRate: z.string(),
  avgShowView: z.string(),
  avgSeatView: z.string(),
  sumBoxDesc: z.string(),
  sumSplitBoxDesc: z.string(),
})

const RealtimeMovieSchema = z.object({
  title: z.string(),
  showCountDesc: z.string(),
  viewCountDesc: z.string(),
  splitBoxOffice: z.string(),
  splitBoxOfficeUnit: z.string(),
  boxOffice: z.string(),
  boxOfficeUnit: z.string(),
  updateGapSecond: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
  list: z.array(RealtimeMovieItemSchema),
})

const RealtimeTvItemSchema = z.object({
  programmeName: z.string(),
  channelName: z.string(),
  marketRate: z.number(),
  marketRateDesc: z.string(),
  attentionRate: z.number(),
  attentionRateDesc: z.string(),
})

const RealtimeTvSchema = z.object({
  updateGapSecond: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
  list: z.array(RealtimeTvItemSchema),
})

const RealtimeWebItemSchema = z.object({
  seriesId: z.number().int(),
  seriesName: z.string(),
  releaseInfo: z.string(),
  platformDesc: z.string(),
  platformTxt: z.number().int(),
  currHeat: z.number(),
  currHeatDesc: z.string(),
  barValue: z.number(),
})

const RealtimeWebSchema = z.object({
  updateGapSecond: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
  list: z.array(RealtimeWebItemSchema),
})

const globalRoute = createRoute({
  method: 'get',
  path: '/maoyan/global-box-office',
  summary: '全球电影票房总榜',
  description: '获取猫眼专业版全球电影票房总榜。',
  request: { query: CacheQuerySchema },
  responses: {
    200: successResponse(GlobalBoxOfficeSchema, '全球电影票房总榜'),
    502: errorResponse('上游服务请求失败'),
  },
})

const createRealtimeRoute = (path: string, summary: string, description: string, schema: z.ZodType) =>
  createRoute({
    method: 'get',
    path,
    summary,
    description,
    request: {
      query: CacheQuerySchema.extend({
        date: z
          .string()
          .regex(/^(\d{4}-?\d{2}-?\d{2})$/, '日期格式需为 YYYY-MM-DD 或 YYYYMMDD')
          .optional()
          .openapi({ description: '查询日期，默认当日' }),
      }),
    },
    responses: {
      200: successResponse(schema, '实时票房数据'),
      502: errorResponse('上游服务请求失败'),
    },
  })

const movieRoute = createRealtimeRoute(
  '/maoyan/realtime/movie',
  '实时电影票房',
  '获取猫眼实时电影票房排行。',
  RealtimeMovieSchema,
)
const tvRoute = createRealtimeRoute(
  '/maoyan/realtime/tv',
  '实时电视收视',
  '获取猫眼实时电视收视排行。',
  RealtimeTvSchema,
)
const webRoute = createRealtimeRoute(
  '/maoyan/realtime/web',
  '实时网播热度',
  '获取猫眼实时网播热度排行。',
  RealtimeWebSchema,
)

function formatBoxOffice(boxOffice: number | string, decimals = 2): string {
  const amount = Number(boxOffice)
  const UNIT_WAN = 10 ** 4
  const UNIT_YI = 10 ** 8
  const UNIT_WAN_YI = 10 ** 12
  const formatNumber = (num: number) => num.toFixed(decimals).replace(/\.?0+$/, '')

  if (amount < UNIT_WAN) return `${formatNumber(amount)}元`
  if (amount < UNIT_YI) return `${formatNumber(amount / UNIT_WAN)}万元`
  if (amount < UNIT_WAN_YI) return `${formatNumber(amount / UNIT_YI)}亿元`
  return `${formatNumber(amount / UNIT_WAN_YI)}万亿元`
}

async function fetchGlobalBoxOffice() {
  const html = await fetchText('https://piaofang.maoyan.com/i/globalBox/historyRank', {
    headers: { referer: 'https://piaofang.maoyan.com/' },
  })
  const json = /var props = (\{.*?\});/.exec(html)?.[1] || '{}'
  let detail: any = {}
  try {
    const sanitized = json.replace(/([:,\[])\s*undefined\b/g, '$1 null')
    detail = JSON.parse(sanitized)?.data?.detail ?? {}
  } catch {
    throw new HTTPException(502, { message: '解析全球票房数据失败' })
  }
  const now = dayjs().tz(TZ_SHANGHAI)

  return {
    list: ((detail.list ?? []) as any[])
      .toSorted((a, b) => Number(b.rawValue) - Number(a.rawValue))
      .map((item, index) => ({
        rank: index + 1,
        maoyanId: Number(item.movieId ?? 0),
        movieName: String(item.movieName ?? ''),
        releaseYear: String(item.releaseTime ?? ''),
        boxOffice: Number(item.rawValue ?? 0),
        boxOfficeDesc: formatBoxOffice(Number(item.rawValue ?? 0)),
      })),
    tip: String(detail.tips ?? ''),
    updated: now.format(),
    updatedAt: now.valueOf(),
  }
}

const md5 = (input: string) => crypto.createHash('md5').update(input, 'utf8').digest('hex')
const base64 = (str: string) => Buffer.from(str, 'utf-8').toString('base64')

function getMygsig(path: string, qs: string) {
  const payload = {
    ...Object.fromEntries(new URLSearchParams(qs).entries()),
    path,
  }
  const sortedStr = Object.entries(payload)
    .toSorted((a, b) => a[0].toLowerCase().localeCompare(b[0].toLowerCase()))
    .map(([, value]) => value)
    .join('_')
  const ts = Date.now()

  return JSON.stringify({
    m1: '0.0.3',
    m2: 0,
    m3: '0.0.67_tool',
    ms1: md5(`581409236#${sortedStr}$${ts}`),
    ts,
    ts1: ts - Math.random() * 3000,
  })
}

function getMaoyanParams() {
  const fixedParams = { method: 'GET', key: 'A013F70DB97834C0A5492378BD76C53A' }
  const signData: Record<string, any> = {
    timeStamp: Date.now(),
    'User-Agent': base64('Mozilla/5.0 Chrome/147.0.0.0 Safari/537.36'),
    index: Math.floor(Math.random() * 1000 + 1),
    channelId: 40009,
    sVersion: 2,
  }
  const signKey = md5(new URLSearchParams({ ...fixedParams, ...signData }).toString().replace(/\s+/g, ' '))

  return new URLSearchParams({ ...signData, signKey })
}

function extractWoffUrl(cssString = '') {
  const match = cssString.match(/url\(["']?(\/\/[^"'()]*\.woff[^"'()]*?)["']?\)/i)
  if (!match) return null
  return match[1].startsWith('//') ? `https:${match[1]}` : match[1]
}

async function processFontEncoding(data: any) {
  const fontUrl = extractWoffUrl(data.fontStyle)
  if (!fontUrl) return data

  const response = await fetchWithTimeout(fontUrl)
  if (!response.ok) return data
  const buffer = Buffer.from(await response.arrayBuffer())
  const font = create(buffer)

  if (font.type !== 'WOFF') return data

  const numbers: Array<{ unicode: string; num: number }> = []
  for (const codePoint of font.characterSet) {
    const glyph = font.glyphForCodePoint(codePoint)
    const unicode = `&#x${codePoint.toString(16).toLowerCase().padStart(4, '0')};`
    const commands = glyph.path.commands
    const num =
      numCommandsMap.find((entry) =>
        entry.commandsList.some((list) => list.every((cmd, idx) => cmd === commands[idx]?.command)),
      )?.num ?? null

    if (num !== null) numbers.push({ unicode, num })
  }

  const skipNum = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !numbers.find((entry) => entry.num === n)) ?? '*'
  const decode = (value: string) =>
    String(value ?? '').replace(/&#x[0-9a-f]{4};/g, (match) => {
      const found = numbers.find((entry) => entry.unicode === match)
      return found ? found.num.toString() : String(skipNum)
    })

  const info = data.movieList.data.nationBoxInfo
  info.nationBoxSplitUnit.num = decode(info.nationBoxSplitUnit.num)
  info.nationSplitBoxSplitUnit.num = decode(info.nationSplitBoxSplitUnit.num)

  for (const item of data.movieList.data.list) {
    item.boxSplitUnit.num = decode(item.boxSplitUnit.num)
    item.splitBoxSplitUnit.num = decode(item.splitBoxSplitUnit.num)
  }

  return data
}

async function fetchRealtimeFrom(type: 'movie' | 'tv' | 'web', date: string | undefined, useProxy: boolean) {
  const params = getMaoyanParams()
  if (date) {
    const normalized = date.includes('-') ? date : `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`
    const parsed = dayjs(normalized)
    if (parsed.isValid()) params.set('showDate', parsed.tz(TZ_SHANGHAI).format('YYYYMMDD'))
  }

  const pathMap = {
    movie: '/i/api/dashboard-ajax/movie',
    tv: '/i/api/dashboard/getTVData',
    web: '/i/api/dashboard/webHeatData',
  }
  const upstreamPath = pathMap[type]
  const base = useProxy ? 'https://proxy.viki.moe' : 'https://piaofang.maoyan.com'
  const query = new URLSearchParams(params)
  if (useProxy) query.set('proxy-host', 'piaofang.maoyan.com')

  const body = await fetchJson<any>(`${base}${upstreamPath}?${query}`, {
    headers: {
      'User-Agent': USER_AGENT,
      referer: 'https://piaofang.maoyan.com/',
      ...(useProxy ? {} : { mygsig: getMygsig(upstreamPath, params.toString()) }),
    },
  })

  const data: any = { calendar: body.calendar, fontStyle: body.fontStyle }
  if ('movieList' in body) data.movieList = { success: true, data: body.movieList }
  if ('tvListAll' in body) data.tvList = { success: true, data: body.tvListAll.data }
  if ('dataList' in body) data.webList = { success: true, data: body.dataList }

  if (type === 'movie') await processFontEncoding(data)

  const formatUpdated = (timestamp: number) => (timestamp ? dayjs(timestamp).tz(TZ_SHANGHAI).format() : '')

  if (type === 'movie') {
    const info = data.movieList?.data?.nationBoxInfo ?? {}
    const updateInfo = data.movieList?.data?.updateInfo ?? {}
    const updatedAt = Number(updateInfo.updateTimestamp ?? 0)

    return {
      title: String(info.title ?? ''),
      showCountDesc: String(info.showCountDesc ?? ''),
      viewCountDesc: String(info.viewCountDesc ?? ''),
      splitBoxOffice: String(info.nationBoxSplitUnit?.num ?? ''),
      splitBoxOfficeUnit: String(info.nationBoxSplitUnit?.unit ?? ''),
      boxOffice: String(info.nationSplitBoxSplitUnit?.num ?? ''),
      boxOfficeUnit: String(info.nationSplitBoxSplitUnit?.unit ?? ''),
      updateGapSecond: Number(updateInfo.updateGapSecond ?? 0),
      updated: formatUpdated(updatedAt),
      updatedAt,
      list: ((data.movieList?.data?.list ?? []) as any[]).map((item) => ({
        movieId: Number(item.movieInfo?.movieId ?? 0),
        movieName: String(item.movieInfo?.movieName ?? ''),
        releaseInfo: String(item.movieInfo?.releaseInfo ?? ''),
        boxOffice: String(item.boxSplitUnit?.num ?? ''),
        boxOfficeUnit: String(item.boxSplitUnit?.unit ?? ''),
        boxOfficeDesc: `${item.boxSplitUnit?.num ?? ''}${item.boxSplitUnit?.unit ?? ''}`,
        boxOfficeRate: String(item.boxRate ?? ''),
        splitBoxOffice: String(item.splitBoxSplitUnit?.num ?? ''),
        splitBoxOfficeUnit: String(item.splitBoxSplitUnit?.unit ?? ''),
        splitBoxOfficeDesc: `${item.splitBoxSplitUnit?.num ?? ''}${item.splitBoxSplitUnit?.unit ?? ''}`,
        splitBoxOfficeRate: String(item.splitBoxRate ?? ''),
        showCount: Number(item.showCount ?? 0),
        showCountRate: String(item.showCountRate ?? ''),
        avgShowView: String(item.avgShowView ?? ''),
        avgSeatView: String(item.avgSeatView ?? ''),
        sumBoxDesc: String(item.sumBoxDesc ?? ''),
        sumSplitBoxDesc: String(item.sumSplitBoxDesc ?? ''),
      })),
    }
  }

  if (type === 'tv') {
    const updateInfo = data.tvList?.data?.updateInfo ?? {}
    const updatedAt = Number(updateInfo.updateTimestamp ?? 0)

    return {
      updateGapSecond: Number(updateInfo.updateGapSecond ?? 0),
      updated: formatUpdated(updatedAt),
      updatedAt,
      list: ((data.tvList?.data?.list ?? []) as any[]).map((item) => ({
        programmeName: String(item.programmeName ?? ''),
        channelName: String(item.channelName ?? ''),
        marketRate: Number(item.marketRate ?? 0),
        marketRateDesc: String(item.marketRateDesc ?? ''),
        attentionRate: Number(item.attentionRate ?? 0),
        attentionRateDesc: String(item.attentionRateDesc ?? ''),
      })),
    }
  }

  const updateInfo = data.webList?.data?.updateInfo ?? {}
  const updatedAt = Number(updateInfo.updateTimestamp ?? 0)

  return {
    updateGapSecond: Number(updateInfo.updateGapSecond ?? 0),
    updated: formatUpdated(updatedAt),
    updatedAt,
    list: ((data.webList?.data?.list ?? []) as any[]).map((item) => ({
      seriesId: Number(item.seriesInfo?.seriesId ?? 0),
      seriesName: String(item.seriesInfo?.name ?? ''),
      releaseInfo: String(item.seriesInfo?.releaseInfo ?? ''),
      platformDesc: String(item.seriesInfo?.platformDesc ?? ''),
      platformTxt: Number(item.seriesInfo?.platformTxt ?? 0),
      currHeat: Number(item.currHeat ?? 0),
      currHeatDesc: String(item.currHeatDesc ?? ''),
      barValue: Number(item.barValue ?? 0),
    })),
  }
}

function emptyRealtime(type: 'movie' | 'tv' | 'web') {
  const now = dayjs().tz(TZ_SHANGHAI)
  const updated = now.format()
  const updatedAt = now.valueOf()

  if (type === 'movie') {
    return {
      title: '',
      showCountDesc: '',
      viewCountDesc: '',
      splitBoxOffice: '',
      splitBoxOfficeUnit: '',
      boxOffice: '',
      boxOfficeUnit: '',
      updateGapSecond: 0,
      updated,
      updatedAt,
      list: [],
    }
  }

  return { updateGapSecond: 0, updated, updatedAt, list: [] }
}

async function fetchRealtime(type: 'movie' | 'tv' | 'web', date?: string) {
  try {
    return await fetchRealtimeFrom(type, date, false)
  } catch {
    try {
      return await fetchRealtimeFrom(type, date, true)
    } catch {
      return emptyRealtime(type)
    }
  }
}

export const maoyanRouter = new OpenAPIHono<V3Env>()

maoyanRouter.openapi(globalRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const data = await withCache('maoyan:global', 60 * 60 * 1000, fetchGlobalBoxOffice, forceUpdate)

  return respondJson(c, data, {
    text: (value) =>
      `全球电影票房总榜（猫眼）\n\n${value.list
        .slice(0, 20)
        .map((item) => `${item.rank}. ${item.movieName} (${item.releaseYear}) - ${item.boxOfficeDesc}`)
        .join('\n')}\n\n${value.tip}`,
    markdown: (value) =>
      `# 全球电影票房总榜\n\n| 排名 | 电影名称 | 上映年份 | 票房 |\n|------|----------|----------|------|\n${value.list
        .slice(0, 20)
        .map((item) => `| ${item.rank} | ${item.movieName} | ${item.releaseYear} | ${item.boxOfficeDesc} |`)
        .join('\n')}\n\n${value.tip ? `> ${value.tip}\n\n` : ''}*更新时间: ${value.updated}*\n\n*数据来源: 猫眼专业版*`,
  })
})

maoyanRouter.openapi(movieRoute, async (c) => {
  const { date, forceUpdate } = c.req.valid('query')
  const data = await withCache(
    `maoyan:realtime:movie:${date ?? 'today'}`,
    5 * 60 * 1000,
    () => fetchRealtime('movie', date),
    forceUpdate,
  )

  return respondJson(c, data, {
    text: (value) =>
      `今日实时票房排行\n\n${value.list
        .slice(0, 20)
        .map((item, index) => `${index + 1}. ${item.movieName} - ${item.boxOfficeDesc}/${item.releaseInfo}`)
        .join('\n')}\n\n数据来源：猫眼专业版`,
    markdown: (value) =>
      `# 今日实时票房排行\n\n*更新时间: ${value.updated}*\n\n| 排名 | 电影名称 | 实时票房 | 上映信息 |\n|------|----------|----------|----------|\n${value.list
        .slice(0, 20)
        .map((item, index) => `| ${index + 1} | ${item.movieName} | ${item.boxOfficeDesc} | ${item.releaseInfo} |`)
        .join('\n')}\n\n*数据来源: 猫眼专业版*`,
  })
})

maoyanRouter.openapi(tvRoute, async (c) => {
  const { date, forceUpdate } = c.req.valid('query')
  const data = await withCache(
    `maoyan:realtime:tv:${date ?? 'today'}`,
    5 * 60 * 1000,
    () => fetchRealtime('tv', date),
    forceUpdate,
  )

  return respondJson(c, data, {
    text: (value) =>
      `今日实时电视收视排行\n\n${value.list
        .slice(0, 20)
        .map(
          (item, index) => `${index + 1}. ${item.programmeName} - ${item.channelName}/${item.marketRate.toFixed(2)}%`,
        )
        .join('\n')}\n\n数据来源：猫眼专业版`,
    markdown: (value) =>
      `# 今日实时电视收视排行\n\n*更新时间: ${value.updated}*\n\n| 排名 | 节目名称 | 频道 | 收视率 |\n|------|----------|------|--------|\n${value.list
        .slice(0, 20)
        .map(
          (item, index) =>
            `| ${index + 1} | ${item.programmeName} | ${item.channelName} | ${item.marketRate.toFixed(2)}% |`,
        )
        .join('\n')}\n\n*数据来源: 猫眼专业版*`,
  })
})

maoyanRouter.openapi(webRoute, async (c) => {
  const { date, forceUpdate } = c.req.valid('query')
  const data = await withCache(
    `maoyan:realtime:web:${date ?? 'today'}`,
    5 * 60 * 1000,
    () => fetchRealtime('web', date),
    forceUpdate,
  )

  return respondJson(c, data, {
    text: (value) =>
      `今日实时网播热度排行\n\n${value.list
        .slice(0, 20)
        .map((item, index) => `${index + 1}. ${item.seriesName} - ${item.currHeatDesc}/${item.releaseInfo}`)
        .join('\n')}\n\n数据来源：猫眼专业版`,
    markdown: (value) =>
      `# 今日实时网播热度排行\n\n*更新时间: ${value.updated}*\n\n| 排名 | 剧集名称 | 当前热度 | 上映信息 |\n|------|----------|----------|----------|\n${value.list
        .slice(0, 20)
        .map((item, index) => `| ${index + 1} | ${item.seriesName} | ${item.currHeatDesc} | ${item.releaseInfo} |`)
        .join('\n')}\n\n*数据来源: 猫眼专业版*`,
  })
})
