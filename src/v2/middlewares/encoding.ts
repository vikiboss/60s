import type { MiddlewareHandler } from 'hono'

import { config } from '../../config.ts'
import type { AppEnv } from '../core/env.ts'

export function encoding(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const value = c.req.query(config.encodingParamName)

    if (value) {
      c.set('encoding', value)
    }

    await next()
  }
}
