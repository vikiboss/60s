import { defineMiddleware } from 'hono/handler'

import type { V3Env } from '../env.ts'

const REQUEST_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

export const requestId = defineMiddleware<V3Env>(async (c, next) => {
  const incoming = c.req.header('x-request-id')
  const id = incoming && REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID().replaceAll('-', '').slice(0, 10)

  c.set('requestId', id)
  c.header('X-Request-Id', id)

  await next()
})
