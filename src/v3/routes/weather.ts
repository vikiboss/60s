import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getWeather, WeatherSchema } from '../services/weather.ts'

const route = createRoute({
  method: 'get',
  path: '/weather',
  tags: ['生活服务'],
  summary: '天气与预报',
  description: '获取指定城市的实时天气、空气质量、生活指数、预警，以及逐小时与逐日预报。',
  request: {
    query: CacheQuerySchema.extend({
      location: z.string().trim().min(1).openapi({ description: '城市名称' }),
      city: z.string().trim().optional().default('').openapi({ description: '城市名称（用于消歧）' }),
      province: z.string().trim().optional().default('').openapi({ description: '省份名称（用于消歧）' }),
      days: z.coerce.number().int().min(1).max(7).default(7).openapi({ description: '逐日预报天数（1-7），默认 7' }),
      hours: z.coerce
        .number()
        .int()
        .min(1)
        .max(48)
        .default(24)
        .openapi({ description: '逐小时预报小时数（1-48），默认 24' }),
    }),
  },
  responses: {
    200: successResponse(WeatherSchema, '天气与预报'),
    404: errorResponse('未找到城市'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerWeatherRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { location, city, province, days, hours, forceUpdate } = c.req.valid('query')
    const data = await getWeather(location, city, province, days, hours, forceUpdate)

    return respondJson(c, data, {
      text: (value) => {
        const lines = [
          value.location.name,
          `${value.weather.condition} ${value.weather.temperature}°C`,
          `湿度 ${value.weather.humidity}% ${value.weather.wind.direction}${value.weather.wind.power}`,
        ]
        if (value.airQuality)
          lines.push(`AQI ${value.airQuality.aqi} ${value.airQuality.quality} PM2.5:${value.airQuality.pm25}`)
        for (const alert of value.alerts) lines.push(`预警: ${alert.type}${alert.level}`)
        if (value.hourlyForecast.length) {
          lines.push('', '逐时:')
          for (const hour of value.hourlyForecast.slice(0, 6)) {
            lines.push(`${hour.time} ${hour.condition} ${hour.temperature}°`)
          }
        }
        if (value.dailyForecast.length) {
          lines.push('', `未来 ${value.dailyForecast.length} 日:`)
          for (const day of value.dailyForecast) {
            lines.push(
              `${day.date} ${day.day.condition} ${day.minTemperature}-${day.maxTemperature}° AQI ${day.airQuality.aqi}`,
            )
          }
        }
        return lines.join('\n')
      },
    })
  })
}
