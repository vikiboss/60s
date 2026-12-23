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

  app.doc('/openapi.json', openApiConfig)

  const endpoints = Object.keys(app.getOpenAPIDocument(openApiConfig).paths).map((path) => `/v3${path}`)
  const versionInfo = buildVersionInfo('v3', endpoints, { openapi: '/v3/openapi.json' })

  app.get('/', (c) => c.json(withMeta(c, versionInfo)))

  app.all('*', (c) => c.json(buildErrorBody(c, { code: 'NOT_FOUND', message: '接口不存在' }), 404))

  app.onError(handleV3Error())

  return app
}

export type V3AppType = ReturnType<typeof createV3App>
