import type { MiddlewareHandler } from 'hono'

import { V2_DEPRECATION } from '../../config.ts'
import type { AppEnv } from '../core/env.ts'

export function deprecation(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    await next()

    const origin = new URL(c.req.url).origin
    c.res.headers.set('Deprecation', 'true')
    c.res.headers.set('Sunset', V2_DEPRECATION.sunset)
    c.res.headers.set('Link', `<${origin}/v3>; rel="successor-version", <${origin}/skill.md>; rel="describedby"`)
    c.res.headers.set('Warning', V2_DEPRECATION.warning)
  }
}
