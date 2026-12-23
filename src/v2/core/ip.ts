import type { Context } from 'hono'

import type { AppEnv } from './env.ts'

const IP_HEADERS = ['x-forwarded-for', 'x-real-ip', 'x-client-ip', 'x-real-client-ip']

export function getClientIpFromHeaders(headers: Headers): string {
  for (const field of IP_HEADERS) {
    const value = headers.get(field)?.trim()

    if (value) {
      const firstIp = value.split(',')[0].trim()
      if (firstIp) return firstIp
    }
  }

  return ''
}

export function getIp(c: Context<AppEnv>): string {
  const headerIp = getClientIpFromHeaders(c.req.raw.headers)
  if (headerIp) return headerIp

  return c.env?.incoming?.socket?.remoteAddress || ''
}
