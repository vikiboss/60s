import type { MiddlewareHandler } from 'hono'

import { Common } from '../common.ts'
import { getIp } from '../core/ip.ts'
import type { AppEnv } from '../core/env.ts'
import { jsonResponse } from '../core/response.ts'
import { config } from '../../config.ts'

const list: string[] = process.env.BLACKLIST_IPS ? JSON.parse(process.env.BLACKLIST_IPS) : []

export function blacklist(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const ip = getIp(c)

    Common.debug(`[BLACKLIST] blacklist IP list: ${list.join(', ')}`)

    if (ip && list.includes(ip)) {
      return jsonResponse(
        Common.buildJson(null, 403, `由于滥用等原因，该 IP (${ip}) 已被禁止，如有疑问请联系 ${config.author}`),
        403,
      )
    }

    await next()
  }
}
