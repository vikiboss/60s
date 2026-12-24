import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { ForecastSchema, getWeatherForecast } from '../services/weather-forecast.ts'

const route = createRoute({
  method: 'get',
  path: '/weather-forecast',
  summary: '天气预报',
  description: '获取指定城市的逐小时与逐日天气预报。',
  request: {
    query: CacheQuerySchema.extend({
      location: z.string().trim().min(1).optional().default('北京').openapi({ description: '城市名称，默认 北京' }),
      city: z.string().trim().optional().default('').openapi({ description: '城市名称（用于消歧）' }),
      province: z.string().trim().optional().default('').openapi({ description: '省份名称（用于消歧）' }),
      days: z.coerce.number().int().min(1).max(8).default(7).openapi({ description: '预报天数（1-8），默认 7' }),
    }),
  },
  responses: {
    200: successResponse(ForecastSchema, '天气预报'),
    404: errorResponse('未找到城市'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerWeatherForecastRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { location, city, province, days, forceUpdate } = c.req.valid('query')
    const data = await getWeatherForecast(location, city, province, days, forceUpdate)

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
    })
  })
}
