import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import {
  fetchAirQuality,
  fetchWeatherData,
  formatIsoTime,
  formatIsoTimeAt,
  getCityInfo,
  LocationSchema,
  mapLocation,
  parseSunEvent,
  SunEventSchema,
  toFloat,
  toInt,
} from '../lib/weather.ts'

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

export const RealtimeSchema = z.object({
  location: LocationSchema,
  weather: WeatherSchema,
  airQuality: AirQualitySchema.nullable(),
  sunrise: SunEventSchema.nullable(),
  lifeIndices: z.array(LifeIndexSchema),
  alerts: z.array(AlertSchema),
})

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
          cityCount: toInt(air.total),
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
          description: String(alarm.detail ?? ''),
          updated: dayjs(alarm.update_time).tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
          updatedAt: dayjs(alarm.update_time).valueOf(),
        }))
      : [],
  }
}

export function getRealtimeWeather(location: string, city: string, province: string, forceUpdate = false) {
  return withCache(
    `weather:realtime:${location}:${city}:${province}`,
    10 * 60 * 1000,
    () => fetchRealtime(location, city, province),
    forceUpdate,
  )
}
