import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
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

const LocationSchema = z.object({
  name: z.string(),
  province: z.string(),
  city: z.string(),
  county: z.string(),
})

const WeatherSchema = z.object({
  condition: z.string(),
  conditionCode: z.string(),
  temperature: z.number().int(),
  humidity: z.number().int(),
  pressure: z.number().int(),
  precipitation: z.number(),
  windDirection: z.string(),
  windPower: z.string(),
  weatherIcon: z.string(),
  weatherColors: z.array(z.string()),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const AirQualitySchema = z.object({
  aqi: z.number().int(),
  level: z.number().int(),
  quality: z.string(),
  pm25: z.number().int(),
  pm10: z.number().int(),
  co: z.number(),
  no2: z.number().int(),
  o3: z.number().int(),
  so2: z.number().int(),
  rank: z.number().int(),
  totalCities: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const SunEventSchema = z.object({
  sunrise: z.string(),
  sunriseAt: z.number().int(),
  sunriseDesc: z.string(),
  sunset: z.string(),
  sunsetAt: z.number().int(),
  sunsetDesc: z.string(),
})

const LifeIndexSchema = z.object({
  key: z.string(),
  name: z.string(),
  level: z.string(),
  description: z.string(),
})

const AlertSchema = z.object({
  type: z.string(),
  level: z.string(),
  levelCode: z.string(),
  province: z.string(),
  city: z.string(),
  county: z.string(),
  detail: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const RealtimeSchema = z.object({
  location: LocationSchema,
  weather: WeatherSchema,
  airQuality: AirQualitySchema.nullable(),
  sunrise: SunEventSchema.nullable(),
  lifeIndices: z.array(LifeIndexSchema),
  alerts: z.array(AlertSchema),
})

const HourlyForecastSchema = z.object({
  datetime: z.string(),
  temperature: z.number().int(),
  condition: z.string(),
  conditionCode: z.string(),
  windDirection: z.string(),
  windPower: z.string(),
  weatherIcon: z.string(),
})

const DailyForecastSchema = z.object({
  date: z.string(),
  dayCondition: z.string(),
  dayConditionCode: z.string(),
  nightCondition: z.string(),
  nightConditionCode: z.string(),
  maxTemperature: z.number().int(),
  minTemperature: z.number().int(),
  dayWindDirection: z.string(),
  dayWindPower: z.string(),
  nightWindDirection: z.string(),
  nightWindPower: z.string(),
  aqi: z.number().int(),
  aqiLevel: z.number().int(),
  airQuality: z.string(),
  dayWeatherIcon: z.string(),
  nightWeatherIcon: z.string(),
})

const ForecastSchema = z.object({
  location: LocationSchema,
  hourlyForecast: z.array(HourlyForecastSchema),
  dailyForecast: z.array(DailyForecastSchema),
  sunriseSunset: z.array(SunEventSchema),
})

const baseQuery = CacheQuerySchema.extend({
  location: z.string().trim().min(1).optional().default('北京').openapi({ description: '城市名称，默认 北京' }),
  city: z.string().trim().optional().default('').openapi({ description: '城市名称（用于消歧）' }),
  province: z.string().trim().optional().default('').openapi({ description: '省份名称（用于消歧）' }),
})

const realtimeRoute = createRoute({
  method: 'get',
  path: '/weather/realtime',
  summary: '实时天气',
  description: '获取指定城市的实时天气、空气质量、日出日落、生活指数与预警信息。',
  request: { query: baseQuery },
  responses: {
    200: successResponse(RealtimeSchema, '实时天气'),
    404: errorResponse('未找到城市'),
    502: errorResponse('上游服务请求失败'),
  },
})

const forecastRoute = createRoute({
  method: 'get',
  path: '/weather/forecast',
  summary: '天气预报',
  description: '获取指定城市的逐小时与逐日天气预报。',
  request: {
    query: baseQuery.extend({
      days: z.coerce.number().int().min(1).max(8).default(7).openapi({ description: '预报天数（1-8），默认 7' }),
    }),
  },
  responses: {
    200: successResponse(ForecastSchema, '天气预报'),
    404: errorResponse('未找到城市'),
    502: errorResponse('上游服务请求失败'),
  },
})

const toInt = (value: unknown) => Number.parseInt(String(value ?? '0'), 10) || 0
const toFloat = (value: unknown) => Number.parseFloat(String(value ?? '0')) || 0

function formatCompactTime(value: string): string {
  const str = String(value ?? '')
  if (str.length < 12) return str
  return `${str.slice(0, 4)}-${str.slice(4, 6)}-${str.slice(6, 8)} ${str.slice(8, 10)}:${str.slice(10, 12)}:00`
}

function formatIsoTime(value: string): string {
  const formatted = formatCompactTime(value)
  const parsed = dayjs.tz(formatted, TZ_SHANGHAI)
  return parsed.isValid() ? parsed.format() : ''
}

function formatIsoTimeAt(value: string): number {
  const formatted = formatCompactTime(value)
  const parsed = dayjs.tz(formatted, TZ_SHANGHAI)
  return parsed.isValid() ? parsed.valueOf() : 0
}

function formatSunrise(date: string, time: string) {
  const normalized = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)} ${time}:00`
  const parsed = dayjs.tz(normalized, TZ_SHANGHAI)
  return {
    sunrise: parsed.format(),
    sunriseAt: parsed.valueOf(),
    sunriseDesc: time,
  }
}

function parseSunEvent(date: string, sunrise: string, sunset: string) {
  const rise = formatSunrise(date, sunrise)
  const set = formatSunrise(date, sunset)
  return {
    sunrise: rise.sunrise,
    sunriseAt: rise.sunriseAt,
    sunriseDesc: sunrise,
    sunset: set.sunrise,
    sunsetAt: set.sunriseAt,
    sunsetDesc: sunset,
  }
}

interface CityInfo {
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

async function getCityInfo(location: string, city: string, province: string) {
  return withCache(`weather:city:${location}:${city}:${province}`, 24 * 60 * 60 * 1000, () =>
    searchCity(location, city, province),
  )
}

async function fetchWeatherData(cityInfo: CityInfo) {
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

async function fetchAirQuality(cityInfo: CityInfo) {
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

function mapLocation(location: string, cityInfo: CityInfo) {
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

async function fetchRealtime(location: string, city: string, province: string) {
  const cityInfo = await getCityInfo(location, city, province)
  const [weatherData, airData] = await Promise.all([fetchWeatherData(cityInfo), fetchAirQuality(cityInfo)])
  const observe = weatherData.observe
  const air = airData?.air

  return {
    location: mapLocation(location, cityInfo),
    weather: {
      condition: String(observe.weather ?? ''),
      conditionCode: String(observe.weather_code ?? ''),
      temperature: toInt(observe.degree),
      humidity: toInt(observe.humidity),
      pressure: toInt(observe.pressure),
      precipitation: toFloat(observe.precipitation),
      windDirection: String(observe.wind_direction_name ?? observe.wind_direction ?? ''),
      windPower: String(observe.wind_power ?? ''),
      weatherIcon: String(observe.weather_url ?? ''),
      weatherColors: observe.weather_color || [],
      updated: formatIsoTime(observe.update_time),
      updatedAt: formatIsoTimeAt(observe.update_time),
    },
    airQuality: air
      ? {
          aqi: toInt(air.aqi),
          level: toInt(air.aqi_level),
          quality: String(air.aqi_name ?? ''),
          pm25: toInt(air.pm25),
          pm10: toInt(air.pm10),
          co: toFloat(air.co),
          no2: toInt(air.no2),
          o3: toInt(air.o3),
          so2: toInt(air.so2),
          rank: toInt(air.rank),
          totalCities: toInt(air.total),
          updated: formatIsoTime(air.update_time),
          updatedAt: formatIsoTimeAt(air.update_time),
        }
      : null,
    sunrise: weatherData.rise?.[0]
      ? parseSunEvent(weatherData.rise[0].time, weatherData.rise[0].sunrise, weatherData.rise[0].sunset)
      : null,
    lifeIndices: Object.entries(weatherData.index || {})
      .filter(([, value]: any) => value?.name && value?.info && value?.detail)
      .map(([key, value]: [string, any]) => ({
        key,
        name: String(value.name),
        level: String(value.info),
        description: String(value.detail),
      })),
    alerts: Array.isArray(weatherData.alarm)
      ? weatherData.alarm.map((alarm: any) => ({
          type: String(alarm.type_name ?? ''),
          level: String(alarm.level_name ?? ''),
          levelCode: String(alarm.level_code ?? ''),
          province: String(alarm.province ?? ''),
          city: String(alarm.city ?? ''),
          county: String(alarm.county ?? ''),
          detail: String(alarm.detail ?? ''),
          updated: dayjs(alarm.update_time).tz(TZ_SHANGHAI).format(),
          updatedAt: dayjs(alarm.update_time).valueOf(),
        }))
      : [],
  }
}

async function fetchForecast(location: string, city: string, province: string, days: number) {
  const cityInfo = await getCityInfo(location, city, province)
  const weatherData = await fetchWeatherData(cityInfo)

  return {
    location: mapLocation(location, cityInfo),
    hourlyForecast: Array.isArray(weatherData.forecast_1h)
      ? weatherData.forecast_1h.slice(0, 48).map((hour: any) => {
          const value = String(hour.update_time ?? '')
          const datetime =
            value.length >= 12
              ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)} ${value.slice(8, 10)}:${value.slice(10, 12)}`
              : value
          return {
            datetime,
            temperature: toInt(hour.degree),
            condition: String(hour.weather ?? ''),
            conditionCode: String(hour.weather_code ?? ''),
            windDirection: String(hour.wind_direction ?? ''),
            windPower: String(hour.wind_power ?? ''),
            weatherIcon: String(hour.weather_url ?? ''),
          }
        })
      : [],
    dailyForecast: Array.isArray(weatherData.forecast_24h)
      ? weatherData.forecast_24h.slice(0, Math.min(days, 8)).map((day: any) => ({
          date: String(day.time ?? ''),
          dayCondition: String(day.day_weather ?? ''),
          dayConditionCode: String(day.day_weather_code ?? ''),
          nightCondition: String(day.night_weather ?? ''),
          nightConditionCode: String(day.night_weather_code ?? ''),
          maxTemperature: toInt(day.max_degree),
          minTemperature: toInt(day.min_degree),
          dayWindDirection: String(day.day_wind_direction ?? ''),
          dayWindPower: String(day.day_wind_power ?? ''),
          nightWindDirection: String(day.night_wind_direction ?? ''),
          nightWindPower: String(day.night_wind_power ?? ''),
          aqi: toInt(day.aqi),
          aqiLevel: toInt(day.aqi_level),
          airQuality: String(day.aqi_name ?? ''),
          dayWeatherIcon: String(day.day_weather_url ?? ''),
          nightWeatherIcon: String(day.night_weather_url ?? ''),
        }))
      : [],
    sunriseSunset: Array.isArray(weatherData.rise)
      ? weatherData.rise
          .slice(0, Math.min(days, 15))
          .map((day: any) => parseSunEvent(day.time, day.sunrise, day.sunset))
      : [],
  }
}

export const weatherRouter = new OpenAPIHono<V3Env>()

weatherRouter.openapi(realtimeRoute, async (c) => {
  const { location, city, province, forceUpdate } = c.req.valid('query')
  const data = await withCache(
    `weather:realtime:${location}:${city}:${province}`,
    10 * 60 * 1000,
    () => fetchRealtime(location, city, province),
    forceUpdate,
  )

  return respondJson(c, data, {
    text: (value) => {
      const lines = [
        value.location.name,
        `${value.weather.condition} ${value.weather.temperature}°C`,
        `湿度 ${value.weather.humidity}% ${value.weather.windDirection}${value.weather.windPower}`,
      ]
      if (value.airQuality)
        lines.push(`AQI ${value.airQuality.aqi} ${value.airQuality.quality} PM2.5:${value.airQuality.pm25}`)
      if (value.sunrise) lines.push(`日出 ${value.sunrise.sunriseDesc} 日落 ${value.sunrise.sunsetDesc}`)
      for (const alert of value.alerts) lines.push(`预警: ${alert.type}${alert.level}`)
      return lines.join('\n')
    },
    markdown: (value) => {
      const sections = [
        `# ${value.location.name} 天气`,
        `## 当前天气\n\n**${value.weather.condition}** ${value.weather.temperature}°C\n\n- 湿度: ${value.weather.humidity}%\n- 风向风力: ${value.weather.windDirection} ${value.weather.windPower}\n- 气压: ${value.weather.pressure}hPa\n- 降水量: ${value.weather.precipitation}mm\n\n*更新时间: ${value.weather.updated}*`,
      ]
      if (value.airQuality) {
        const air = value.airQuality
        sections.push(
          `## 空气质量\n\n**${air.quality}** AQI: **${air.aqi}** (全国排名 ${air.rank}/${air.totalCities})\n\n| 指标 | 数值 |\n|------|------|\n| PM2.5 | ${air.pm25} μg/m³ |\n| PM10 | ${air.pm10} μg/m³ |\n| NO₂ | ${air.no2} μg/m³ |\n| SO₂ | ${air.so2} μg/m³ |\n| O₃ | ${air.o3} μg/m³ |\n| CO | ${air.co} mg/m³ |`,
        )
      }
      if (value.sunrise) {
        sections.push(`## 日出日落\n\n- 日出: ${value.sunrise.sunriseDesc}\n- 日落: ${value.sunrise.sunsetDesc}`)
      }
      if (value.lifeIndices.length) {
        sections.push(
          `## 生活指数\n\n${value.lifeIndices.map((item) => `### ${item.name}\n\n**${item.level}**\n\n${item.description}`).join('\n\n')}`,
        )
      }
      if (value.alerts.length) {
        sections.push(
          `## 预警信息\n\n${value.alerts.map((alert) => `### ${alert.type} ${alert.level}\n\n${alert.detail}\n\n*发布时间: ${alert.updated}*`).join('\n\n---\n\n')}`,
        )
      }
      return sections.join('\n\n')
    },
  })
})

weatherRouter.openapi(forecastRoute, async (c) => {
  const { location, city, province, days, forceUpdate } = c.req.valid('query')
  const data = await withCache(
    `weather:forecast:${location}:${city}:${province}:${days}`,
    10 * 60 * 1000,
    () => fetchForecast(location, city, province, days),
    forceUpdate,
  )

  return respondJson(c, data, {
    text: (value) => {
      const lines = [value.location.name, '', '逐时:']
      value.hourlyForecast.slice(0, 6).forEach((hour) => {
        lines.push(`${hour.datetime.split(' ')[1] ?? hour.datetime} ${hour.condition} ${hour.temperature}°`)
      })
      lines.push('', '未来几日:')
      value.dailyForecast.forEach((day) => {
        lines.push(`${day.date} ${day.dayCondition} ${day.minTemperature}-${day.maxTemperature}° AQI ${day.aqi}`)
      })
      return lines.join('\n')
    },
    markdown: (value) => {
      const sections = [`# ${value.location.name} 天气预报`]
      if (value.hourlyForecast.length) {
        sections.push(
          `## 逐小时预报\n\n| 时间 | 天气 | 温度 | 风向风力 |\n|------|------|------|----------|\n${value.hourlyForecast
            .slice(0, 12)
            .map(
              (hour) =>
                `| ${hour.datetime.split(' ')[1] ?? hour.datetime} | ${hour.condition} | ${hour.temperature}°C | ${hour.windDirection}${hour.windPower} |`,
            )
            .join('\n')}`,
        )
      }
      if (value.dailyForecast.length) {
        sections.push(
          `## 未来${value.dailyForecast.length}天预报\n\n${value.dailyForecast
            .map(
              (day) =>
                `### ${day.date}\n\n**白天**: ${day.dayCondition} | **夜间**: ${day.nightCondition}\n\n**${day.minTemperature}°C ~ ${day.maxTemperature}°C**\n\n- 白天风力: ${day.dayWindDirection}${day.dayWindPower}\n- 夜间风力: ${day.nightWindDirection}${day.nightWindPower}\n- 空气质量: ${day.airQuality} (AQI ${day.aqi})`,
            )
            .join('\n\n---\n\n')}`,
        )
      }
      if (value.sunriseSunset.length) {
        sections.push(
          `## 日出日落时间\n\n| 日出 | 日落 |\n|------|------|\n${value.sunriseSunset
            .map((day) => `| ${day.sunriseDesc} | ${day.sunsetDesc} |`)
            .join('\n')}`,
        )
      }
      return sections.join('\n\n')
    },
  })
})
