import { Hono } from 'hono'

import { buildApiInfo } from './api-info.ts'
import { createV2App } from './v2/app.ts'
import { createV3App, handleV3Error } from './v3/app.ts'

export function createApp() {
  const app = new Hono({ strict: false })
  app.get('/', (c) => c.json(buildApiInfo()))
  app.get('/health', (c) => c.text('ok'))

  app.route('/v3', createV3App())
  app.route('/v2', createV2App())

  app.onError(handleV3Error())
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: '接口不存在' } }, 404))

  return app
}

export const app = createApp()
