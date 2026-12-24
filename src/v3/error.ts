import { HTTPException } from 'hono/http-exception'
import { buildErrorBody, getRequestId } from './lib/response.ts'

import type { V3Env } from './env.ts'
import type { Context, Env, ErrorHandler } from 'hono'

const HTTP_ERROR_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  406: 'NOT_ACCEPTABLE',
  409: 'CONFLICT',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
}

export function handleV3Error<E extends Env>(): ErrorHandler<E> {
  return (err, c) => {
    const ctx = c as unknown as Context<V3Env>

    if (err instanceof HTTPException) {
      if (err.res) return err.getResponse()

      return c.json(
        buildErrorBody(ctx, {
          code: HTTP_ERROR_CODES[err.status] ?? 'HTTP_ERROR',
          message: err.message,
        }),
        err.status,
      )
    }

    const detail = String(err?.message || err)
      .replace(/\s+/g, ' ')
      .slice(0, 200)
    console.error(`${getRequestId(ctx)} ERROR ${detail}`)
    return c.json(buildErrorBody(ctx, { code: 'INTERNAL_ERROR', message: '服务器内部错误' }), 500)
  }
}
