import type { ErrorHandler } from 'hono'

import { Common } from '../common.ts'
import type { AppEnv } from '../core/env.ts'
import { jsonResponse, textResponse } from '../core/response.ts'

export function handleGlobalError(): ErrorHandler<AppEnv> {
  return (err, c) => {
    const encoding = c.get('encoding')
    const isJSON = !encoding || encoding === 'json'
    const message = `服务器出错了... ${err?.message || err}`

    const detail = String(err?.message || err)
      .replace(/\s+/g, ' ')
      .slice(0, 200)
    console.error(`${c.get('requestId') ?? '-'} ERROR ${detail}`)

    return isJSON ? jsonResponse(Common.buildJson(null, 500, message), 500) : textResponse(message, 500)
  }
}
