import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchText } from '../lib/fetch.ts'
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

const BaikeSchema = z.object({
  title: z.string(),
  description: z.string(),
  abstract: z.string(),
  cover: z.string(),
  hasOther: z.boolean(),
  url: z.string(),
})

const BingDailySchema = z.object({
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

const ChemicalSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  mass: z.number().or(z.literal('')),
  formula: z.string(),
  monoisotopicMass: z.number().or(z.literal('')),
  image: z.string(),
})

const baikeRoute = createRoute({
  method: 'get',
  path: '/baike/lemma',
  summary: '百度百科词条',
  description: '查询百度百科词条摘要信息。',
  request: {
    query: z.object({
      word: z.string().trim().min(1).openapi({ description: '词条名称' }),
    }),
  },
  responses: {
    200: successResponse(BaikeSchema, '百科词条'),
    404: errorResponse('未找到相关词条'),
    502: errorResponse('上游服务请求失败'),
  },
})

const bingRoute = createRoute({
  method: 'get',
  path: '/bing/daily',
  summary: '必应每日壁纸',
  description: '获取必应每日壁纸图片及说明。',
  request: { query: CacheQuerySchema },
  responses: {
    200: successResponse(BingDailySchema, '必应每日壁纸'),
    502: errorResponse('上游服务请求失败'),
  },
})

const chemicalRoute = createRoute({
  method: 'get',
  path: '/tool/chemical',
  summary: '化学物质查询',
  description: '按 ChemSpider ID 查询化学物质信息，不传 ID 则随机查询。',
  request: {
    query: z.object({
      id: z.coerce
        .number()
        .int()
        .min(1)
        .max(60_000_000)
        .optional()
        .openapi({ description: 'ChemSpider ID（1-60000000），不传则随机' }),
    }),
  },
  responses: {
    200: successResponse(ChemicalSchema, '化学物质信息'),
    404: errorResponse('未找到对应化学物质'),
    502: errorResponse('上游服务请求失败'),
  },
})

async function fetchBaike(word: string) {
  const api = new URL('https://baike.baidu.com/api/openapi/BaikeLemmaCardApi')
  api.searchParams.set('appid', '379020')
  api.searchParams.set('bk_key', word)

  let data: any
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      data = await fetchJson<any>(api.toString())
      if (data?.title) break
    } catch {
      // 重试
    }
  }

  if (!data?.title) {
    throw new HTTPException(404, { message: '未找到相关词条' })
  }

  return {
    title: String(data.title ?? ''),
    description: String(data.desc ?? ''),
    abstract: String(data.abstract ?? ''),
    cover: String(data.image ?? ''),
    hasOther: Boolean(data.hasOther),
    url: String(data.url ?? ''),
  }
}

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
      updated: now.format(),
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
    updated: now.format(),
    updatedAt: now.valueOf(),
  }
}

function toFixedNumber(value: unknown, fixed: number): number | '' {
  const num = Number(value)
  return Number.isFinite(num) ? Number(num.toFixed(fixed)) : ''
}

async function fetchChemical(id: number) {
  const html = await fetchText(`https://www.chemspider.com/Chemical-Structure.${id}.html`)
  const raw = /id="__NUXT_DATA__"[^>]*>([^<]*)</.exec(html)?.[1] || '[]'
  const data = JSON.parse(raw)

  if (!Array.isArray(data) || !data[9]) {
    throw new HTTPException(404, { message: `未找到 ID 为 ${id} 的化学物质` })
  }

  return {
    id,
    name: String(data[9] ?? ''),
    mass: toFixedNumber(data[16], 3),
    formula: String(data[13] ?? ''),
    monoisotopicMass: toFixedNumber(data[17], 3),
    image: `https://legacy.chemspider.com/ImagesHandler.ashx?id=${id}`,
  }
}

export const referenceRouter = new OpenAPIHono<V3Env>()

referenceRouter.openapi(baikeRoute, async (c) => {
  const { word } = c.req.valid('query')
  const data = await withCache(`baike:${word}`, 60 * 60 * 1000, () => fetchBaike(word))

  return respondJson(c, data, {
    text: (value) => `${value.title}: ${value.abstract} (详情: ${value.url})`,
    markdown: (value) =>
      `# ${value.title}\n\n${value.description ? `> ${value.description}\n\n` : ''}${value.cover ? `![${value.title}](${value.cover})\n\n` : ''}${value.abstract}\n\n${value.hasOther ? '**注**: 该词条有其他义项\n\n' : ''}[查看完整词条](${value.url})`,
  })
})

referenceRouter.openapi(bingRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const data = await withCache('bing:daily', 60 * 60 * 1000, fetchBingDaily, forceUpdate)

  return respondJson(c, data, {
    text: (value) => value.cover,
    markdown: (value) =>
      `# ${value.title || '必应每日壁纸'}\n\n${value.headline ? `## ${value.headline}\n\n` : ''}${value.description ? `${value.description}\n\n` : ''}${value.cover ? `![${value.title}](${value.cover})\n\n` : ''}${value.copyright ? `*${value.copyright}*` : ''}`,
  })
})

referenceRouter.openapi(chemicalRoute, async (c) => {
  const { id } = c.req.valid('query')
  const finalId = id ?? Math.floor(Math.random() * 60_000_000) + 1
  const data = await fetchChemical(finalId)

  return respondJson(c, data, {
    text: (value) =>
      `化学物质信息\n名称: ${value.name}\n分子式: ${value.formula}\n质量: ${value.mass}\n单同位素质量: ${value.monoisotopicMass}`,
    markdown: (value) =>
      `# 化学物质信息\n\n## ${value.name}\n\n**分子式**: ${value.formula}\n\n**质量**: ${value.mass}\n\n**单同位素质量**: ${value.monoisotopicMass}\n\n![结构式](${value.image})\n\n*ID: ${value.id}*`,
  })
})
