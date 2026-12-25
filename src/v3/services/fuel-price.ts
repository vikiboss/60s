import { z } from '@hono/zod-openapi'
import { load } from 'cheerio'
import { HTTPException } from 'hono/http-exception'

import fuelRegions from '../data/fuel-regions.json' with { type: 'json' }
import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 60 * 60 * 1000

const FuelItemSchema = z.object({
  name: z.string(),
  price: z.number(),
  priceText: z.string(),
})

const FuelTrendSchema = z.object({
  nextAdjustment: z.string(),
  nextAdjustmentAt: z.number().int(),
  nextAdjustmentText: z.string(),
  direction: z.string(),
  changeTon: z.number(),
  changeTonText: z.string(),
  changeLiterMin: z.number(),
  changeLiterMax: z.number(),
  changeLiterText: z.string(),
  description: z.string(),
})

export const FuelPriceSchema = z.object({
  region: z.string(),
  trend: FuelTrendSchema.nullable(),
  items: z.array(FuelItemSchema),
  url: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const sortedFuelRegions = fuelRegions.toSorted((a, b) => a.region.length - b.region.length)

async function fetchFuelPrice(target: (typeof sortedFuelRegions)[number]) {
  const url = `http://www.qiyoujiage.com${target.url}`
  const html = await fetchText(url)
  const $ = load(html)
  const items: Array<{ name: string; price: number; priceText: string }> = []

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
      items.push({ name, price, priceText: `${price.toFixed(2)} 元/升` })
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
  const now = dayjs().tz(TZ_SHANGHAI)
  let trend: z.infer<typeof FuelTrendSchema> | null = null

  if (dateMatch || directionMatch) {
    const direction = directionMatch ? directionMatch[1] : '搁浅'
    const nextAdjustmentText = dateMatch ? dateMatch[1] : ''
    const nextMatch = /^(\d{1,2})月(\d{1,2})日(\d{1,2})时$/.exec(nextAdjustmentText)
    let nextAdjustment = ''
    let nextAdjustmentAt = 0
    if (nextMatch) {
      const year = now.year()
      let dt = dayjs.tz(
        `${year}-${nextMatch[1].padStart(2, '0')}-${nextMatch[2].padStart(2, '0')} ${nextMatch[3].padStart(2, '0')}:00:00`,
        TZ_SHANGHAI,
      )
      if (dt.isValid()) {
        if (dt.isBefore(now)) dt = dt.add(1, 'year')
        nextAdjustment = dt.format(DATETIME_FORMAT)
        nextAdjustmentAt = dt.valueOf()
      }
    }
    const changeTon = tonMatch ? Number.parseInt(tonMatch[2], 10) : 0
    const changeLiterMin = literMatch ? Number.parseFloat(literMatch[1]) : 0
    const changeLiterMax = literMatch ? Number.parseFloat(literMatch[2]) : 0
    const changeTonText = tonMatch ? `${direction}${tonMatch[2]}元/吨` : ''
    const changeLiterText =
      changeLiterMin && changeLiterMax ? `${changeLiterMin.toFixed(2)}元/升-${changeLiterMax.toFixed(2)}元/升` : ''
    const descParts: string[] = []
    if (nextAdjustmentText) descParts.push(`下次调价时间: ${nextAdjustmentText}`)
    if (direction !== '搁浅') {
      descParts.push(`预计${changeTonText}${changeLiterText ? ` (${changeLiterText})` : ''}`)
    } else {
      descParts.push('预计搁浅（不调整）')
    }
    trend = {
      nextAdjustment,
      nextAdjustmentAt,
      nextAdjustmentText,
      direction,
      changeTon,
      changeTonText,
      changeLiterMin,
      changeLiterMax,
      changeLiterText,
      description: descParts.join('，'),
    }
  }

  return {
    region: target.region,
    trend,
    items,
    url,
    updated: now.format(DATETIME_FORMAT),
    updatedAt: now.valueOf(),
  }
}

export function getFuelPrice(location: string, forceUpdate = false) {
  const target = sortedFuelRegions.find((entry) => entry.region.endsWith(location))
  if (!target) throw new HTTPException(400, { message: `暂不支持 ${location} 区域查询` })
  return withCache(`finance:fuel:${target.url}`, CACHE_TTL, () => fetchFuelPrice(target), forceUpdate)
}
