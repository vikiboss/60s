import { buildErrorBody, withMeta } from './lib/response.ts'
import { buildOpenApiDocument } from './lib/openapi.ts'
import { buildVersionInfo } from '../api-info.ts'
import { cors } from 'hono/cors'
import { handleV3Error } from './error.ts'
import { OpenAPIHono } from '@hono/zod-openapi'
import { registerRoutes } from './register-routes.ts'
import { requestId } from './middlewares/request-id.ts'
import { timing } from './middlewares/timing.ts'

import type { V3Env } from './env.ts'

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
  app.use('*', cors({ origin: '*', allowMethods: ['*'], allowHeaders: ['*'], exposeHeaders: ['*'] }))

  registerRoutes(app)

  const openApiDocument = buildOpenApiDocument(app)
  app.get('/openapi.json', (c) => c.json(openApiDocument))

  const endpoints = Object.keys(openApiDocument.paths).map((path) => `/v3${path}`)
  const versionInfo = buildVersionInfo('v3', endpoints, { openapi: '/v3/openapi.json' })

  app.get('/', (c) => c.json(withMeta(c, versionInfo)))
  app.all('*', (c) => c.json(buildErrorBody(c, { code: 'NOT_FOUND', message: '接口不存在' }), 404))

  app.onError(handleV3Error())

  return app
}

export type V3AppType = ReturnType<typeof createV3App>
