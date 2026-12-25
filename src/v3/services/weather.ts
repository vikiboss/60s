import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import {
  fetchWeatherData,
  formatIsoTime,
  formatIsoTimeAt,
  getCityInfo,
  LocationSchema,
  mapLocation,
  toFloat,
  toInt,
} from '../lib/weather.ts'

const CACHE_TTL = 10 * 60 * 1000
const MAX_DAYS = 8
const MAX_HOURS = 48
const ICON_MARKER = '/xw/tianqi/'

const WindSchema = z.object({
  direction: z.string(),
  power: z.string(),
})

const WeatherSummarySchema = z.object({
  condition: z.string(),
  conditionCode: z.string(),
  wind: WindSchema,
  icon: z.string().openapi({ description: '图标键，对应顶层 icons 中的 URL' }),
})

const AirQualitySummarySchema = z.object({
  aqi: z.number().int(),
  level: z.number().int(),
  quality: z.string(),
})

const CurrentWeatherSchema = WeatherSummarySchema.extend({
  temperature: z.number().int(),
  humidity: z.number().int(),
  pressure: z.number().int(),
  precipitation: z.number(),
  colors: z.array(z.string()),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const AirQualitySchema = AirQualitySummarySchema.extend({
  pm25: z.number().int(),
  pm10: z.number().int(),
  co: z.number(),
  no2: z.number().int(),
  o3: z.number().int(),
  so2: z.number().int(),
  rank: z.number().int(),
  cityCount: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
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
  description: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const HourlyForecastSchema = WeatherSummarySchema.extend({
  date: z.string(),
  time: z.string(),
  temperature: z.number().int(),
})

const DailyForecastSchema = z.object({
  date: z.string(),
  minTemperature: z.number().int(),
  maxTemperature: z.number().int(),
  day: WeatherSummarySchema,
  night: WeatherSummarySchema,
  airQuality: AirQualitySummarySchema,
})

export const WeatherSchema = z.object({
  location: LocationSchema,
  weather: CurrentWeatherSchema,
  airQuality: AirQualitySchema.nullable(),
  lifeIndices: z.array(LifeIndexSchema),
  alerts: z.array(AlertSchema),
  hourlyForecast: z.array(HourlyForecastSchema),
  dailyForecast: z.array(DailyForecastSchema),
  icons: z.record(z.string(), z.string()).openapi({ description: '图标键到完整 URL 的映射' }),
})

function createIconRegistry() {
  const icons: Record<string, string> = {}

  const ref = (url: unknown) => {
    const value = String(url ?? '')
    if (!value) return ''
    const index = value.indexOf(ICON_MARKER)
    const key = index >= 0 ? value.slice(index + ICON_MARKER.length).replace(/\.png(?:\?.*)?$/, '') : value
    icons[key] = value
    return key
  }

  return { icons, ref }
}

async function fetchWeather(location: string, city: string, province: string) {
  const cityInfo = await getCityInfo(location, city, province)
  const weatherData = await fetchWeatherData(cityInfo)
  const observe = weatherData.observe
  const air = weatherData.air
  const { icons, ref } = createIconRegistry()

  const hourlyForecast = Array.isArray(weatherData.forecast_1h)
    ? weatherData.forecast_1h.slice(0, MAX_HOURS).map((hour: any) => {
        const value = String(hour.update_time ?? '')
        const date = value.length >= 8 ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}` : ''
        const time = value.length >= 12 ? `${value.slice(8, 10)}:${value.slice(10, 12)}` : ''
        return {
          date,
          time,
          temperature: toInt(hour.degree),
          condition: String(hour.weather ?? ''),
          conditionCode: String(hour.weather_code ?? ''),
          wind: {
            direction: String(hour.wind_direction ?? ''),
            power: String(hour.wind_power ?? ''),
          },
          icon: ref(hour.weather_url),
        }
      })
    : []

  const dailyForecast = Array.isArray(weatherData.forecast_24h)
    ? weatherData.forecast_24h.slice(0, MAX_DAYS).map((day: any) => ({
        date: String(day.time ?? ''),
        minTemperature: toInt(day.min_degree),
        maxTemperature: toInt(day.max_degree),
        day: {
          condition: String(day.day_weather ?? ''),
          conditionCode: String(day.day_weather_code ?? ''),
          wind: {
            direction: String(day.day_wind_direction ?? ''),
            power: String(day.day_wind_power ?? ''),
          },
          icon: ref(day.day_weather_url),
        },
        night: {
          condition: String(day.night_weather ?? ''),
          conditionCode: String(day.night_weather_code ?? ''),
          wind: {
            direction: String(day.night_wind_direction ?? ''),
            power: String(day.night_wind_power ?? ''),
          },
          icon: ref(day.night_weather_url),
        },
        airQuality: {
          aqi: toInt(day.aqi),
          level: toInt(day.aqi_level),
          quality: String(day.aqi_name ?? ''),
        },
      }))
    : []

  return {
    location: mapLocation(location, cityInfo),
    weather: {
      condition: String(observe.weather ?? ''),
      conditionCode: String(observe.weather_code ?? ''),
      wind: {
        direction: String(observe.wind_direction_name ?? observe.wind_direction ?? ''),
        power: String(observe.wind_power ?? ''),
      },
      icon: ref(observe.weather_url),
      temperature: toInt(observe.degree),
      humidity: toInt(observe.humidity),
      pressure: toInt(observe.pressure),
      precipitation: toFloat(observe.precipitation),
      colors: observe.weather_color || [],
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
          cityCount: toInt(air.total),
          updated: formatIsoTime(air.update_time),
          updatedAt: formatIsoTimeAt(air.update_time),
        }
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
          description: String(alarm.detail ?? ''),
          updated: dayjs(alarm.update_time).tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
          updatedAt: dayjs(alarm.update_time).valueOf(),
        }))
      : [],
    hourlyForecast,
    dailyForecast,
    icons,
  }
}

export async function getWeather(
  location: string,
  city: string,
  province: string,
  days = 7,
  hours = 24,
  forceUpdate = false,
) {
  const data = await withCache(
    `weather:${location}:${city}:${province}`,
    CACHE_TTL,
    () => fetchWeather(location, city, province),
    forceUpdate,
  )
  const today = dayjs().tz(TZ_SHANGHAI).format('YYYY-MM-DD')
  const dailyForecast = data.dailyForecast.filter((day) => day.date >= today).slice(0, days)

  return {
    ...data,
    hourlyForecast: data.hourlyForecast.slice(0, hours),
    dailyForecast,
  }
}
