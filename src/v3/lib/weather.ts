import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { withCache } from './cache.ts'
import { fetchJson } from './fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from './time.ts'

export const LocationSchema = z.object({
  name: z.string(),
  province: z.string(),
  city: z.string(),
  county: z.string(),
})

export const SunEventSchema = z.object({
  sunrise: z.string(),
  sunriseAt: z.number().int(),
  sunriseText: z.string(),
  sunset: z.string(),
  sunsetAt: z.number().int(),
  sunsetText: z.string(),
})

export const toInt = (value: unknown) => Number.parseInt(String(value ?? '0'), 10) || 0
export const toFloat = (value: unknown) => Number.parseFloat(String(value ?? '0')) || 0

function formatCompactTime(value: string): string {
  const str = String(value ?? '')
  if (str.length < 12) return str
  return `${str.slice(0, 4)}-${str.slice(4, 6)}-${str.slice(6, 8)} ${str.slice(8, 10)}:${str.slice(10, 12)}:00`
}

export function formatIsoTime(value: string): string {
  const formatted = formatCompactTime(value)
  const parsed = dayjs.tz(formatted, TZ_SHANGHAI)
  return parsed.isValid() ? parsed.format(DATETIME_FORMAT) : ''
}

export function formatIsoTimeAt(value: string): number {
  const formatted = formatCompactTime(value)
  const parsed = dayjs.tz(formatted, TZ_SHANGHAI)
  return parsed.isValid() ? parsed.valueOf() : 0
}

function formatSunrise(date: string, time: string) {
  const normalized = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)} ${time}:00`
  const parsed = dayjs.tz(normalized, TZ_SHANGHAI)
  return {
    sunrise: parsed.format(DATETIME_FORMAT),
    sunriseAt: parsed.valueOf(),
    sunriseText: time,
  }
}

export function parseSunEvent(date: string, sunrise: string, sunset: string) {
  const rise = formatSunrise(date, sunrise)
  const set = formatSunrise(date, sunset)
  return {
    sunrise: rise.sunrise,
    sunriseAt: rise.sunriseAt,
    sunriseText: sunrise,
    sunset: set.sunrise,
    sunsetAt: set.sunriseAt,
    sunsetText: sunset,
  }
}

export interface CityInfo {
  province: string
  city: string
  county?: string
  code: string
}

async function searchCity(location: string, city: string, province: string): Promise<CityInfo> {
  const url = `https://i.news.qq.com/city/like?source=pc&city=${encodeURIComponent(location)}`
  const body = await fetchJson<any>(url, {
    headers: { Referer: 'https://news.qq.com/', Accept: 'application/json' },
  })

  if (body?.status !== 200) throw new HTTPException(502, { message: `城市搜索失败: ${body?.message || '未知错误'}` })
  const entries = Object.entries(body?.data ?? {}) as Array<[string, string]>
  if (!entries.length) throw new HTTPException(404, { message: `未找到城市: ${location}` })

  const [code, locationStr] =
    entries.find(([, str]) => (province && str.includes(province)) || (city && str.includes(city))) || entries[0]
  const [p, c, county] = String(locationStr)
    .split(',')
    .map((part) => part.trim())
  const normalizedProvince =
    /(省|市|自治区|特别行政区)$/.test(p) || ['北京', '上海', '天津', '重庆'].includes(p) ? p : `${p}省`
  const normalizedCity = /(市|地区|自治州|盟)$/.test(c) ? c : `${c}市`

  return {
    province: ['北京', '上海', '天津', '重庆'].includes(normalizedProvince)
      ? `${normalizedProvince}市`
      : normalizedProvince,
    city: normalizedCity,
    county: county || undefined,
    code,
  }
}

export async function getCityInfo(location: string, city: string, province: string) {
  return withCache(`weather:city:${location}:${city}:${province}`, 24 * 60 * 60 * 1000, () =>
    searchCity(location, city, province),
  )
}

export async function fetchWeatherData(cityInfo: CityInfo) {
  const province = encodeURIComponent(cityInfo.province)
  const city = encodeURIComponent(cityInfo.city)
  const county = cityInfo.county ? encodeURIComponent(cityInfo.county) : ''
  const url = `https://i.news.qq.com/weather/common?source=pc&weather_type=observe%7Cforecast_1h%7Cforecast_24h%7Cindex%7Calarm%7Climit%7Ctips%7Crise&province=${province}&city=${city}&county=${county}`
  const body = await fetchJson<any>(url, {
    headers: { Referer: 'https://news.qq.com/', Accept: 'application/json' },
  })

  if (body?.status !== 200)
    throw new HTTPException(502, { message: `天气数据获取失败: ${body?.message || '未知错误'}` })
  if (!body?.data?.observe) throw new HTTPException(502, { message: '未获取到天气观测数据' })
  return body.data as any
}

export async function fetchAirQuality(cityInfo: CityInfo) {
  const province = encodeURIComponent(cityInfo.province)
  const city = encodeURIComponent(cityInfo.city)
  const url = `https://i.news.qq.com/weather/common?source=pc&weather_type=air%7Crise&province=${province}&city=${city}`
  const body = await fetchJson<any>(url, {
    headers: { Referer: 'https://news.qq.com/', Accept: 'application/json' },
  })

  if (body?.status !== 200)
    throw new HTTPException(502, { message: `空气质量数据获取失败: ${body?.message || '未知错误'}` })
  return body.data as any
}

export function mapLocation(location: string, cityInfo: CityInfo) {
  const strip = (value: string) =>
    value.replace(/(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市|地区|自治州|盟)$/, '')
  const provinceName = strip(cityInfo.province)
  const cityName = strip(cityInfo.city)
  const countyName = strip(cityInfo.county || '')
  const parts = [provinceName]
  if (cityName && cityName !== provinceName) parts.push(cityName)
  if (countyName && countyName !== cityName && countyName !== provinceName) parts.push(countyName)
  return {
    name: parts.join('') || location,
    province: cityInfo.province,
    city: cityInfo.city,
    county: cityInfo.county || '',
  }
}
