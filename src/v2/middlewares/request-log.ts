import type { MiddlewareHandler } from 'hono'

import type { AppEnv } from '../core/env.ts'

const REQUEST_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

function requestId(incoming: string | undefined): string {
  return incoming && REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID().replaceAll('-', '').slice(0, 10)
}

export function requestLog(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const id = requestId(c.req.header('x-request-id'))
    const start = performance.now()

    c.set('requestId', id)

    await next()

    c.header('X-Request-Id', id)
    console.log(`${id} ${c.req.method} ${c.req.path} ${c.res.status} ${Math.round(performance.now() - start)}ms`)
  }
}
