import { defineMiddleware } from 'hono/handler'

import type { V3Env } from '../env.ts'

export const timing = defineMiddleware<V3Env>(async (c, next) => {
  const start = performance.now()

  await next()

  const duration = performance.now() - start
  c.header('Server-Timing', `total;dur=${duration.toFixed(2)}`)
  console.log(`${c.get('requestId') ?? '-'} ${c.req.method} ${c.req.path} ${c.res.status} ${Math.round(duration)}ms`)
})
