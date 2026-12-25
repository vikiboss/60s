import type { Context } from 'hono'

import type { V3Env } from '../env.ts'

export function getRequestId(c: Context<V3Env>): string {
  return c.get('requestId') ?? '-'
}

export function buildErrorBody(error: { code: string; message: string; details?: unknown }) {
  return { error }
}
