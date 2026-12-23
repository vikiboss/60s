import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { load } from 'cheerio'

import fuelRegions from '../data/fuel-regions.json' with { type: 'json' }
import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchText, fetchWithTimeout } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const CACHE_TTL = 60 * 60 * 1000

const RateItemSchema = z.object({
  currency: z.string(),
  rate: z.number(),
})

const ExchangeRateSchema = z.object({
  base: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
  nextUpdated: z.string(),
  nextUpdatedAt: z.number().int(),
  rates: z.array(RateItemSchema),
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

const route = createRoute({
  method: 'get',
  path: '/finance/exchange-rate',
  summary: '汇率查询',
  description: '获取以指定货币为基准的实时汇率列表。',
  request: {
    query: CacheQuerySchema.extend({
      currency: z
        .string()
        .regex(/^[A-Za-z]{3}$/, '货币代码需为 3 位字母')
        .optional()
        .openapi({ description: '基准货币代码（ISO 4217），默认 CNY' }),
    }),
  },
  responses: {
    200: successResponse(ExchangeRateSchema, '汇率列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

async function fetchExchangeRate(currency: string) {
  const response = await fetchJson<any>(`https://open.er-api.com/v6/latest/${currency}`)

  if (response?.result !== 'success' || !response.rates) {
    throw new HTTPException(502, { message: `获取 ${currency} 汇率失败` })
  }

  const updatedAt = (response.time_last_update_unix ?? 0) * 1000
  const nextUpdatedAt = (response.time_next_update_unix ?? 0) * 1000

  return {
    base: response.base_code ?? currency,
    updated: updatedAt ? dayjs(updatedAt).tz(TZ_SHANGHAI).format() : '',
    updatedAt,
    nextUpdated: nextUpdatedAt ? dayjs(nextUpdatedAt).tz(TZ_SHANGHAI).format() : '',
    nextUpdatedAt,
    rates: Object.entries(response.rates as Record<string, number>)
      .map(([code, rate]) => ({ currency: code, rate }))
      .toSorted((a, b) => a.currency.localeCompare(b.currency)),
  }
}

export const financeRouter = new OpenAPIHono<V3Env>()

financeRouter.openapi(route, async (c) => {
  const { currency, forceUpdate } = c.req.valid('query')
  const base = (currency ?? 'CNY').toUpperCase()
  const data = await withCache(`finance:exchange:${base}`, CACHE_TTL, () => fetchExchangeRate(base), forceUpdate)

  return respondJson(c, data, {
    text: (value) =>
      `${value.base} 汇率\n\n${value.rates
        .slice(0, 20)
        .map((item) => `${item.currency} => ${item.rate}`)
        .join('\n')}`,
    markdown: (value) =>
      `# ${value.base} 汇率\n\n> 更新时间: ${value.updated}\n\n| 货币 | 汇率 |\n|------|------|\n${value.rates
        .slice(0, 30)
        .map((item) => `| **${item.currency}** | ${item.rate.toFixed(4)} |`)
        .join('\n')}\n\n*下次更新: ${value.nextUpdated}*`,
  })
})

const FuelItemSchema = z.object({
  name: z.string(),
  price: z.number(),
  priceDesc: z.string(),
})

const FuelTrendSchema = z.object({
  nextAdjustmentDate: z.string(),
  direction: z.string(),
  changeTon: z.number(),
  changeTonDesc: z.string(),
  changeLiterMin: z.number(),
  changeLiterMax: z.number(),
  changeLiterDesc: z.string(),
  description: z.string(),
})

const FuelPriceSchema = z.object({
  region: z.string(),
  trend: FuelTrendSchema.nullable(),
  items: z.array(FuelItemSchema),
  link: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const MetalPriceSchema = z.object({
  name: z.string(),
  sellPrice: z.string(),
  todayPrice: z.string(),
  highPrice: z.string(),
  lowPrice: z.string(),
  unit: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const GoldStoreSchema = z.object({
  brand: z.string(),
  product: z.string(),
  price: z.string(),
  unit: z.string(),
  formatted: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const BankGoldSchema = z.object({
  bank: z.string(),
  product: z.string(),
  price: z.string(),
  unit: z.string(),
  formatted: z.string(),
  time: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const RecycleGoldSchema = z.object({
  type: z.string(),
  price: z.string(),
  unit: z.string(),
  formatted: z.string(),
  purity: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const GoldPriceSchema = z.object({
  date: z.string(),
  metals: z.array(MetalPriceSchema),
  stores: z.array(GoldStoreSchema),
  banks: z.array(BankGoldSchema),
  recycle: z.array(RecycleGoldSchema),
})

const fuelRoute = createRoute({
  method: 'get',
  path: '/finance/fuel-price',
  summary: '今日油价',
  description: '获取指定地区今日油价及下次调价预测。',
  request: {
    query: CacheQuerySchema.extend({
      region: z.string().trim().min(1).optional().default('北京').openapi({ description: '地区名称，默认 北京' }),
    }),
  },
  responses: {
    200: successResponse(FuelPriceSchema, '今日油价'),
    400: errorResponse('暂不支持该地区'),
    502: errorResponse('上游服务请求失败'),
  },
})

const goldPriceRoute = createRoute({
  method: 'get',
  path: '/finance/gold-price',
  summary: '今日金价',
  description: '获取贵金属实时行情、各大金店金价、银行金条金价及黄金回收价格。',
  request: { query: CacheQuerySchema },
  responses: {
    200: successResponse(GoldPriceSchema, '今日金价'),
    502: errorResponse('上游服务请求失败'),
  },
})

const sortedFuelRegions = fuelRegions.toSorted((a, b) => a.region.length - b.region.length)

async function fetchFuelPrice(region: string) {
  const target = sortedFuelRegions.find((entry) => entry.region.endsWith(region))
  if (!target) throw new HTTPException(400, { message: `暂不支持 ${region} 区域查询` })

  const html = await fetchText(`http://www.qiyoujiage.com${target.url}`)
  const $ = load(html)
  const items: Array<{ name: string; price: number; priceDesc: string }> = []

  $('#youjia dl').each((_, dl) => {
    const $dl = $(dl)
    const dts = $dl.find('dt')
    const dds = $dl.find('dd')

    dts.each((index, dt) => {
      const name = $(dt)
        .text()
        .trim()
        .replace(/^[^0-9]+/, '')
      const priceText = $(dds[index]).text().trim()
      const price = Number.parseFloat(priceText) || 0
      items.push({ name, price, priceDesc: `${price.toFixed(2)} 元/升` })
    })
  })

  const trendDiv = $('#youjiaCont > div')
    .filter((_, el) => {
      const style = $(el).attr('style') || ''
      return style.includes('border') && style.includes('#EA5146')
    })
    .first()
  const trendText = (trendDiv.length ? trendDiv.text() : $('#left > div').first().text()) || ''
  const dateMatch = trendText.match(/下次油价(\d+月\d+日\d+时)调整/)
  const directionMatch = trendText.match(/预计(上调|下调|搁浅)/)
  const tonMatch = trendText.match(/(上调|下调)(\d+)元\/吨/)
  const literMatch = trendText.match(/\((\d+\.?\d*)元\/升[-~](\d+\.?\d*)元\/升\)/)
  let trend: z.infer<typeof FuelTrendSchema> | null = null

  if (dateMatch || directionMatch) {
    const direction = directionMatch ? directionMatch[1] : '搁浅'
    const nextAdjustmentDate = dateMatch ? dateMatch[1] : ''
    const changeTon = tonMatch ? Number.parseInt(tonMatch[2], 10) : 0
    const changeLiterMin = literMatch ? Number.parseFloat(literMatch[1]) : 0
    const changeLiterMax = literMatch ? Number.parseFloat(literMatch[2]) : 0
    const changeTonDesc = tonMatch ? `${direction}${tonMatch[2]}元/吨` : ''
    const changeLiterDesc =
      changeLiterMin && changeLiterMax ? `${changeLiterMin.toFixed(2)}元/升-${changeLiterMax.toFixed(2)}元/升` : ''
    const descParts: string[] = []
    if (nextAdjustmentDate) descParts.push(`下次调价时间: ${nextAdjustmentDate}`)
    if (direction !== '搁浅') {
      descParts.push(`预计${changeTonDesc}${changeLiterDesc ? ` (${changeLiterDesc})` : ''}`)
    } else {
      descParts.push('预计搁浅（不调整）')
    }
    trend = {
      nextAdjustmentDate,
      direction,
      changeTon,
      changeTonDesc,
      changeLiterMin,
      changeLiterMax,
      changeLiterDesc,
      description: descParts.join('，'),
    }
  }

  const now = dayjs().tz(TZ_SHANGHAI)
  return {
    region: target.region,
    trend,
    items,
    link: `http://www.qiyoujiage.com${target.url}`,
    updated: now.format(),
    updatedAt: now.valueOf(),
  }
}

const METAL_CONFIGS = [
  { name: '今日金价', start: 1 },
  { name: '黄金价格', start: 1 },
  { name: '黄金_9999', start: 53 },
  { name: '黄金_T+D', start: 57 },
  { name: '伦敦金(现货黄金)', start: 25 },
  { name: '纽约黄金(美国)', start: 33 },
  { name: '白银价格', start: 5 },
  { name: '铂金价格', start: 9 },
  { name: '钯金价格', start: 13 },
] as const

const METAL_UNITS: Record<string, string> = {
  今日金价: '元/克',
  黄金价格: '元/克',
  黄金_9999: '元/克',
  '黄金_T+D': '元/克',
  '伦敦金(现货黄金)': '美元/盎司',
  '纽约黄金(美国)': '美元/盎司',
  白银价格: '元/克',
  铂金价格: '元/克',
  钯金价格: '元/克',
}

async function fetchGoldPrice() {
  const now = dayjs().tz(TZ_SHANGHAI)
  const todayDate = now.startOf('day')

  const fetchMetals = async () => {
    const text = await fetchText(`http://res.huangjinjiage.com.cn/panjia2.js?t=${Date.now()}`)
    const match = /panjia2\s*=\s*"(?<listStr>[^"]+)"/.exec(text)
    if (!match) throw new HTTPException(502, { message: '金价数据解析失败' })
    const list = match.groups?.listStr?.split(',') || []

    return METAL_CONFIGS.map(({ name, start }) => ({
      name,
      sellPrice: list[start] ?? 'N/A',
      todayPrice: list[start + 1] ?? 'N/A',
      highPrice: list[start + 2] ?? 'N/A',
      lowPrice: list[start + 3] ?? 'N/A',
      unit: METAL_UNITS[name],
      updated: now.format(),
      updatedAt: now.valueOf(),
    }))
  }

  const fetchHtml = async () => {
    const response = await fetchWithTimeout('http://www.huangjinjiage.cn/jinrijinjia.html')
    if (!response.ok) throw new HTTPException(502, { message: `上游服务返回异常（${response.status}）` })
    const html = new TextDecoder('gb2312').decode(await response.arrayBuffer())
    const $ = load(html)
    const cleanText = (text: string) => text.replace(/\s+/g, ' ').trim().replace(' 元/克', '元/克')

    const stores: Array<z.infer<typeof GoldStoreSchema>> = []
    $('h2:contains("各大金店今日金价")')
      .parent()
      .next()
      .find('table tbody tr')
      .each((_, row) => {
        const tds = $(row).find('td')
        if (tds.length < 4) return
        stores.push({
          brand: cleanText($(tds[0]).text()),
          product: cleanText($(tds[1]).text()).replace(/价格/, ''),
          price: cleanText($(tds[2]).text()).replace('元/克', '').trim(),
          unit: '元/克',
          formatted: cleanText($(tds[2]).text()),
          updated: todayDate.format('YYYY-MM-DD'),
          updatedAt: todayDate.valueOf(),
        })
      })

    const banks: Array<z.infer<typeof BankGoldSchema>> = []
    $('h2:contains("银行金条今日金价")')
      .parent()
      .next()
      .find('table tbody tr')
      .each((_, row) => {
        const tds = $(row).find('td')
        if (tds.length < 4) return
        const time = cleanText($(tds[3]).text())
        const [hour, minute, second] = time.split(':').map(Number)
        const bankTime = now
          .hour(hour || 0)
          .minute(minute || 0)
          .second(second || 0)
        banks.push({
          bank: cleanText($(tds[0]).text()),
          product: cleanText($(tds[1]).text()).replace(/价格/, ''),
          price: cleanText($(tds[2]).text()).replace('元/克', '').trim(),
          unit: '元/克',
          formatted: cleanText($(tds[2]).text()),
          time,
          updated: bankTime.format(),
          updatedAt: bankTime.valueOf(),
        })
      })

    const recycle: Array<z.infer<typeof RecycleGoldSchema>> = []
    $('h2:contains("黄金回收今日金价")')
      .parent()
      .next()
      .find('table tbody tr')
      .each((_, row) => {
        const tds = $(row).find('td')
        if (tds.length < 4) return
        recycle.push({
          type: cleanText($(tds[0]).text()).replace(/价格/, ''),
          price: cleanText($(tds[1]).text()).replace('元/克', '').trim(),
          unit: '元/克',
          formatted: cleanText($(tds[1]).text()),
          purity: cleanText($(tds[2]).text()),
          updated: todayDate.format('YYYY-MM-DD'),
          updatedAt: todayDate.valueOf(),
        })
      })

    return { stores, banks, recycle }
  }

  const [metals, htmlData] = await Promise.all([fetchMetals(), fetchHtml()])
  return { date: now.format('YYYY-MM-DD'), metals, ...htmlData }
}

financeRouter.openapi(fuelRoute, async (c) => {
  const { region, forceUpdate } = c.req.valid('query')
  const target = sortedFuelRegions.find((entry) => entry.region.endsWith(region))
  if (!target) throw new HTTPException(400, { message: `暂不支持 ${region} 区域查询` })
  const data = await withCache(`finance:fuel:${target.url}`, CACHE_TTL, () => fetchFuelPrice(region), forceUpdate)

  return respondJson(c, data, {
    text: (value) =>
      `今日油价 (${value.region})\n\n${value.items.map((item) => `${item.name}: ${item.priceDesc}`).join('\n')}${value.trend ? `\n\n${value.trend.description}` : ''}\n\n更新时间: ${value.updated}`,
    markdown: (value) =>
      `# 今日油价 (${value.region})\n\n${value.items.map((item) => `- **${item.name}**: ${item.priceDesc}`).join('\n')}${value.trend ? `\n\n> ${value.trend.description}` : ''}\n\n更新时间: ${value.updated}`,
  })
})

financeRouter.openapi(goldPriceRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const data = await withCache('finance:gold', CACHE_TTL, fetchGoldPrice, forceUpdate)

  return respondJson(c, data, {
    text: (value) => {
      const metals = value.metals.map((metal) => `${metal.name}: ${metal.sellPrice}${metal.unit}`).join('\n')
      const stores = value.stores.map((store) => `${store.brand}: ${store.price}`).join('\n')
      const banks = value.banks.map((bank) => `${bank.bank}: ${bank.price}`).join('\n')
      const recycle = value.recycle.map((item) => `${item.type}: ${item.price}`).join('\n')
      return `贵金属价格 (${value.date})\n\n实时行情\n${metals}\n\n各大金店今日金价\n${stores}\n\n银行金条今日金价\n${banks}\n\n黄金回收今日金价\n${recycle}`
    },
    markdown: (value) =>
      `# 贵金属价格\n\n**日期**: ${value.date}\n\n## 实时行情\n\n| 品种 | 卖出价 | 今日价 | 最高价 | 最低价 |\n|------|--------|--------|--------|--------|\n${value.metals
        .map(
          (metal) =>
            `| ${metal.name} | ${metal.sellPrice} | ${metal.todayPrice} | ${metal.highPrice} | ${metal.lowPrice} |`,
        )
        .join(
          '\n',
        )}\n\n## 各大金店今日金价\n\n| 黄金品牌 | 黄金品种 | 今日价格 | 报价时间 |\n|----------|----------|----------|----------|\n${value.stores
        .map((store) => `| ${store.brand} | ${store.product} | ${store.price} | ${store.updated} |`)
        .join(
          '\n',
        )}\n\n## 银行金条今日金价\n\n| 金条品牌 | 金条品种 | 今日价格 | 报价时间 |\n|----------|----------|----------|----------|\n${value.banks
        .map((bank) => `| ${bank.bank} | ${bank.product} | ${bank.price} | ${bank.updated} |`)
        .join(
          '\n',
        )}\n\n## 黄金回收今日金价\n\n| 黄金种类 | 回收价格 | 黄金纯度 | 报价时间 |\n|----------|----------|----------|----------|\n${value.recycle
        .map((item) => `| ${item.type} | ${item.price} | ${item.purity} | ${item.updated} |`)
        .join('\n')}`,
  })
})
