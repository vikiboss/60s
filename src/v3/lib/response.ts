import type { Context } from 'hono'

import type { V3Env } from '../env.ts'
import { dayjs, TZ_SHANGHAI } from './time.ts'

export function getRequestId(c: Context<V3Env>): string {
  return c.get('requestId') ?? '-'
}

export function responseMeta(c: Context<V3Env>) {
  return {
    id: getRequestId(c),
    ts: dayjs().tz(TZ_SHANGHAI).valueOf(),
  }
}

export function withMeta<T>(c: Context<V3Env>, data: T) {
  return {
    data,
    meta: responseMeta(c),
  }
}

export function buildErrorBody(c: Context<V3Env>, error: { code: string; message: string; details?: unknown }) {
  return {
    error,
    meta: responseMeta(c),
  }
}
