import { OpenAPIHono } from '@hono/zod-openapi'
import { cors } from 'hono/cors'

import { buildVersionInfo } from '../api-info.ts'

import type { V3Env } from './env.ts'
import { handleV3Error } from './error.ts'
import { buildErrorBody, withMeta } from './lib/response.ts'
import { openApiConfig } from './openapi.ts'
import { requestId } from './middlewares/request-id.ts'
import { timing } from './middlewares/timing.ts'
import { sixtySecondsRouter } from './routes/60s.ts'
import { calendarRouter } from './routes/calendar.ts'
import { colorRouter } from './routes/color.ts'
import { doubanRouter } from './routes/douban.ts'
import { epicRouter } from './routes/epic.ts'
import { fanyiRouter } from './routes/fanyi.ts'
import { financeRouter } from './routes/finance.ts'
import { funRouter } from './routes/fun.ts'
import { healthRouter } from './routes/health.ts'
import { historyRouter } from './routes/history.ts'
import { hotRouter } from './routes/hot.ts'
import { maoyanRouter } from './routes/maoyan.ts'
import { musicRouter } from './routes/music.ts'
import { newsRouter } from './routes/news.ts'
import { ogRouter } from './routes/og.ts'
import { olympicsRouter } from './routes/olympics.ts'
import { passwordRouter } from './routes/password.ts'
import { qqRouter } from './routes/qq.ts'
import { referenceRouter } from './routes/reference.ts'
import { toolsRouter } from './routes/tools.ts'
import { weatherRouter } from './routes/weather.ts'
import { whoisRouter } from './routes/whois.ts'

export { handleV3Error } from './error.ts'

export function createV3App() {
  const app = new OpenAPIHono<V3Env>({
    defaultHook: (result, c) => {
      if (result.success) return
      return c.json(
        buildErrorBody(c, {
          code: 'VALIDATION_ERROR',
          message: '请求参数校验失败',
          details: result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }),
        400,
      )
    },
  })

  app.use('*', requestId)
  app.use('*', timing)
  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Accept'],
      exposeHeaders: ['X-Request-Id', 'Server-Timing', 'Vary'],
    }),
  )

  app.route('/', sixtySecondsRouter)
  app.route('/', newsRouter)
  app.route('/', hotRouter)
  app.route('/', funRouter)
  app.route('/', epicRouter)
  app.route('/', historyRouter)
  app.route('/', financeRouter)
  app.route('/', doubanRouter)
  app.route('/', olympicsRouter)
  app.route('/', toolsRouter)
  app.route('/', referenceRouter)
  app.route('/', musicRouter)
  app.route('/', maoyanRouter)
  app.route('/', weatherRouter)
  app.route('/', calendarRouter)
  app.route('/', ogRouter)
  app.route('/', whoisRouter)
  app.route('/', fanyiRouter)
  app.route('/', healthRouter)
  app.route('/', passwordRouter)
  app.route('/', colorRouter)
  app.route('/', qqRouter)

  app.doc('/openapi.json', openApiConfig)

  const endpoints = Object.keys(app.getOpenAPIDocument(openApiConfig).paths).map((path) => `/v3${path}`)
  const versionInfo = buildVersionInfo('v3', endpoints, { openapi: '/v3/openapi.json' })

  app.get('/', (c) => c.json(withMeta(c, versionInfo)))

  app.all('*', (c) => c.json(buildErrorBody(c, { code: 'NOT_FOUND', message: '接口不存在' }), 404))

  app.onError(handleV3Error())

  return app
}

export type V3AppType = ReturnType<typeof createV3App>
