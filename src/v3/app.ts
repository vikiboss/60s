import { buildErrorBody } from './lib/response.ts'
import { buildOpenApiDocument } from './lib/openapi.ts'
import { appendValidationExample, formatValidationIssue } from './lib/validation.ts'
import { buildVersionInfo } from '../api-info.ts'
import { cors } from 'hono/cors'
import { handleV3Error } from './error.ts'
import { OpenAPIHono, z } from '@hono/zod-openapi'
import { registerRoutes } from './register-routes.ts'
import { requestId } from './middlewares/request-id.ts'
import { timing } from './middlewares/timing.ts'

import type { V3Env } from './env.ts'

export { handleV3Error } from './error.ts'

z.config({ customError: formatValidationIssue })

const openApiDocsHtml = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>60s API 文档</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module">
      import { createApiReference } from 'https://cdn.jsdelivr.net/npm/@scalar/api-reference/esm.js'

      createApiReference('#app', {
        url: '/v3/openapi.json',
        localization: { locale: 'zh-CN' },
        showDeveloperTools: 'never',
      })
    </script>
  </body>
</html>`

export function createV3App() {
  const app = new OpenAPIHono<V3Env>({
    defaultHook: (result, c) => {
      if (result.success) return
      const pathname = new URL(c.req.url).pathname
      return c.json(
        buildErrorBody({
          code: 'VALIDATION_ERROR',
          message: '请求参数校验失败',
          details: result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: appendValidationExample(issue.message, issue, pathname),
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
  app.get('/docs', (c) => c.html(openApiDocsHtml))

  const endpoints = Object.keys(openApiDocument.paths).map((path) => `/v3${path}`)
  const versionInfo = buildVersionInfo('v3', endpoints, { openapi: '/v3/openapi.json' })

  app.get('/', (c) => c.json(versionInfo))
  app.all('*', (c) => {
    const pathname = new URL(c.req.url).pathname
    const basePath = pathname.replace(/^\/v3/, '').replace(/\/+$/, '')
    const children = basePath
      ? Object.keys(openApiDocument.paths)
          .filter((path) => path.startsWith(`${basePath}/`))
          .map((path) => `/v3${path}`)
      : []

    return c.json(
      buildErrorBody({
        code: 'NOT_FOUND',
        message: children.length ? `接口不存在，请使用子接口：${children.join('、')}` : '接口不存在',
      }),
      404,
    )
  })

  app.onError(handleV3Error())

  return app
}

export type V3AppType = ReturnType<typeof createV3App>
