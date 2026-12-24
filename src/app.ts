import { Hono } from 'hono'

import { buildApiInfo, renderApiInfoHtml } from './api-info.ts'
import { createV2App } from './v2/app.ts'
import { createV3App, handleV3Error } from './v3/app.ts'
import { selectMediaType } from './v3/lib/negotiate.ts'

export function createApp() {
  const app = new Hono({ strict: false })
  app.get('/', (c) => {
    const info = buildApiInfo()
    const mediaType = selectMediaType(c.req.header('accept'), ['application/json', 'text/html'])
    c.header('Vary', 'Accept')
    return mediaType === 'text/html' ? c.html(renderApiInfoHtml(info)) : c.json(info)
  })
  app.get('/health', (c) => c.text('ok'))
  app.get('/favicon.ico', (c) => c.redirect('https://image.viki.moe/share/60s.png'))

  app.route('/v3', createV3App())
  app.route('/v2', createV2App())

  app.onError(handleV3Error())
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: '接口不存在' } }, 404))

  return app
}

export const app = createApp()
