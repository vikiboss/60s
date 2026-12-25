import { z } from '@hono/zod-openapi'
import { load } from 'cheerio'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { fetchText, fetchWithTimeout } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 60 * 60 * 1000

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
  priceText: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const BankGoldSchema = z.object({
  bank: z.string(),
  product: z.string(),
  price: z.string(),
  unit: z.string(),
  priceText: z.string(),
  time: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const RecycleGoldSchema = z.object({
  type: z.string(),
  price: z.string(),
  unit: z.string(),
  priceText: z.string(),
  purity: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

export const GoldPriceSchema = z.object({
  date: z.string(),
  metals: z.array(MetalPriceSchema),
  stores: z.array(GoldStoreSchema),
  banks: z.array(BankGoldSchema),
  recycle: z.array(RecycleGoldSchema),
})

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
      updated: now.format(DATETIME_FORMAT),
      updatedAt: now.valueOf(),
    }))
  }

  const fetchHtml = async () => {
    const response = await fetchWithTimeout('http://www.huangjinjiage.cn/jinrijinjia.html')
    if (!response.ok) throw new HTTPException(502, { message: `上游服务返回异常（${response.status}）` })
    const charset =
      /charset=([^;]+)/i
        .exec(response.headers.get('content-type') ?? '')?.[1]
        ?.trim()
        .replace(/['"]/g, '') ?? 'utf-8'
    const html = new TextDecoder(charset).decode(await response.arrayBuffer())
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
          priceText: cleanText($(tds[2]).text()),
          updated: todayDate.format(DATETIME_FORMAT),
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
          priceText: cleanText($(tds[2]).text()),
          time,
          updated: bankTime.format(DATETIME_FORMAT),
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
          priceText: cleanText($(tds[1]).text()),
          purity: cleanText($(tds[2]).text()),
          updated: todayDate.format(DATETIME_FORMAT),
          updatedAt: todayDate.valueOf(),
        })
      })

    return { stores, banks, recycle }
  }

  const [metals, htmlData] = await Promise.all([fetchMetals(), fetchHtml()])
  return { date: now.format('YYYY-MM-DD'), metals, ...htmlData }
}

export function getGoldPrice(forceUpdate = false) {
  return withCache('finance:gold', CACHE_TTL, fetchGoldPrice, forceUpdate)
}
