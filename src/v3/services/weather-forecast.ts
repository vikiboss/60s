import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import {
  fetchWeatherData,
  getCityInfo,
  LocationSchema,
  mapLocation,
  parseSunEvent,
  SunEventSchema,
  toInt,
} from '../lib/weather.ts'

const HourlyForecastSchema = z.object({
  date: z.string(),
  time: z.string(),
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

export const ForecastSchema = z.object({
  location: LocationSchema,
  hourlyForecast: z.array(HourlyForecastSchema),
  dailyForecast: z.array(DailyForecastSchema),
  sunriseSunset: z.array(SunEventSchema),
})

async function fetchForecast(location: string, city: string, province: string, days: number) {
  const cityInfo = await getCityInfo(location, city, province)
  const weatherData = await fetchWeatherData(cityInfo)

  return {
    location: mapLocation(location, cityInfo),
    hourlyForecast: Array.isArray(weatherData.forecast_1h)
      ? weatherData.forecast_1h.slice(0, 48).map((hour: any) => {
          const value = String(hour.update_time ?? '')
          const date = value.length >= 8 ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}` : ''
          const time = value.length >= 12 ? `${value.slice(8, 10)}:${value.slice(10, 12)}` : ''
          return {
            date,
            time,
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

export function getWeatherForecast(
  location: string,
  city: string,
  province: string,
  days: number,
  forceUpdate = false,
) {
  return withCache(
    `weather:forecast:${location}:${city}:${province}:${days}`,
    10 * 60 * 1000,
    () => fetchForecast(location, city, province, days),
    forceUpdate,
  )
}
