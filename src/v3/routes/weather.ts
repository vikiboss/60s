import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getRealtimeWeather, RealtimeSchema } from '../services/weather.ts'

const route = createRoute({
  method: 'get',
  path: '/weather',
  tags: ['生活服务'],
  summary: '实时天气',
  description: '获取指定城市的实时天气、空气质量、日出日落、生活指数与预警信息。',
  request: {
    query: CacheQuerySchema.extend({
      location: z.string().trim().min(1).optional().default('北京').openapi({ description: '城市名称，默认 北京' }),
      city: z.string().trim().optional().default('').openapi({ description: '城市名称（用于消歧）' }),
      province: z.string().trim().optional().default('').openapi({ description: '省份名称（用于消歧）' }),
    }),
  },
  responses: {
    200: successResponse(RealtimeSchema, '实时天气'),
    404: errorResponse('未找到城市'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerWeatherRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { location, city, province, forceUpdate } = c.req.valid('query')
    const data = await getRealtimeWeather(location, city, province, forceUpdate)

    return respondJson(c, data, {
      text: (value) => {
        const lines = [
          value.location.name,
          `${value.weather.condition} ${value.weather.temperature}°C`,
          `湿度 ${value.weather.humidity}% ${value.weather.windDirection}${value.weather.windPower}`,
        ]
        if (value.airQuality)
          lines.push(`AQI ${value.airQuality.aqi} ${value.airQuality.quality} PM2.5:${value.airQuality.pm25}`)
        if (value.sunrise) lines.push(`日出 ${value.sunrise.sunriseText} 日落 ${value.sunrise.sunsetText}`)
        for (const alert of value.alerts) lines.push(`预警: ${alert.type}${alert.level}`)
        return lines.join('\n')
      },
    })
  })
}
