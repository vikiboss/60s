import { Hono } from 'hono'
import { readFile } from 'node:fs/promises'

import { buildApiInfo, renderApiInfoHtml } from './api-info.ts'
import { config } from './config.ts'
import { createV2App } from './v2/app.ts'
import { createV3App, handleV3Error } from './v3/app.ts'
import { selectMediaType } from './v3/lib/negotiate.ts'

export function createApp() {
  const app = new Hono()
  app.get('/', (c) => {
    const info = buildApiInfo()
    const mediaType = selectMediaType(c.req.header('accept'), ['application/json', 'text/html'])
    c.header('Vary', 'Accept')
    return mediaType === 'text/html' ? c.html(renderApiInfoHtml(info, new URL(c.req.url).origin)) : c.json(info)
  })
  app.get('/health', (c) => c.text('ok'))
  app.get('/favicon.ico', (c) => c.redirect('https://image.viki.moe/share/60s.png'))
  app.get('/skill.md', async (c) => {
    try {
      const content = await readFile(new URL('../skills/60s/SKILL.md', import.meta.url), 'utf8')
      return c.body(content, 200, { 'Content-Type': 'text/markdown; charset=utf-8' })
    } catch {
      return c.redirect(config.skillRaw)
    }
  })

  app.route('/v3', createV3App())
  app.route('/v2', createV2App())

  app.onError(handleV3Error())
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: '接口不存在' } }, 404))

  return app
}

export const app = createApp()
