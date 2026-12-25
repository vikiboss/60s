import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'

const CACHE_TTL = 10 * 60 * 1000

const IpInfoSchema = z.object({
  ip: z.string(),
  continentCode: z.string(),
  country: z.string(),
  countryCode: z.string(),
  region: z.string(),
  city: z.string(),
  postalCode: z.string(),
  timezone: z.string(),
  isp: z.string(),
  organization: z.string(),
  asn: z.string(),
  asnOrganization: z.string(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  source: z.string(),
})

export function getIpInfoSchema() {
  return IpInfoSchema
}

function isValidIpv4(ip: string) {
  const parts = ip.split('.')
  return parts.length === 4 && parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
}

function isValidIpv6(ip: string) {
  const value = ip.toLowerCase()
  if (!value.includes(':')) return false

  const sections = value.split('::')
  if (sections.length > 2) return false

  const groups = sections.flatMap((section) => (section ? section.split(':') : []))
  let groupCount = 0

  for (const [index, group] of groups.entries()) {
    if (index === groups.length - 1 && group.includes('.')) {
      if (!isValidIpv4(group)) return false
      groupCount += 2
    } else if (/^[0-9a-f]{1,4}$/.test(group)) {
      groupCount += 1
    } else {
      return false
    }
  }

  return sections.length === 2 ? groupCount < 8 : groupCount === 8
}

export function isValidIp(ip: string) {
  const value = normalizeIp(ip)
  return isValidIpv4(value) || isValidIpv6(value)
}

function normalizeIp(ip: string) {
  const value = ip.trim()
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(value)
  return mapped ? mapped[1] : value.toLowerCase()
}

function getClientIP(headers: Headers): string {
  const fields = ['cf-connecting-ip', 'x-forwarded-for', 'x-real-ip', 'x-client-ip', 'x-real-client-ip']

  for (const field of fields) {
    const value = headers.get(field)?.trim()
    if (!value) continue

    for (const part of value.split(',')) {
      const ip = normalizeIp(part)
      if (isValidIp(ip)) return ip
    }
  }

  return ''
}

function isLocalIP(ip: string): boolean {
  const value = normalizeIp(ip)

  if (isValidIpv4(value)) {
    const [first, second] = value.split('.').map(Number)
    return (
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 100 && second >= 64 && second <= 127) ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168)
    )
  }

  if (!isValidIpv6(value)) return false
  return (
    value === '::' || value === '::1' || value.startsWith('fc') || value.startsWith('fd') || /^fe[89ab]/.test(value)
  )
}

async function fetchIpInfo(ip: string) {
  const url = ip ? `https://api.ip.sb/geoip/${encodeURIComponent(ip)}` : 'https://api.ip.sb/geoip'
  const data = await fetchJson<any>(url)

  return {
    ip: String(data?.ip ?? ip),
    continentCode: String(data?.continent_code ?? ''),
    country: String(data?.country ?? ''),
    countryCode: String(data?.country_code ?? ''),
    region: String(data?.region ?? ''),
    city: String(data?.city ?? ''),
    postalCode: String(data?.postal_code ?? ''),
    timezone: String(data?.timezone ?? ''),
    isp: String(data?.isp ?? ''),
    organization: String(data?.organization ?? ''),
    asn: data?.asn != null ? String(data.asn) : '',
    asnOrganization: String(data?.asn_organization ?? ''),
    latitude: typeof data?.latitude === 'number' ? data.latitude : null,
    longitude: typeof data?.longitude === 'number' ? data.longitude : null,
    source: 'ip.sb',
  }
}

export async function getIpInfo(inputIp: string | undefined, headers: Headers, forceUpdate = false) {
  const requestedIp = inputIp ? normalizeIp(inputIp) : ''
  const clientIp = requestedIp || getClientIP(headers)
  const targetIp = !requestedIp && (!clientIp || isLocalIP(clientIp)) ? '' : clientIp
  const cacheKey = targetIp ? `ip:geoip:${targetIp}` : 'ip:geoip:self'

  return withCache(cacheKey, CACHE_TTL, () => fetchIpInfo(targetIp), forceUpdate)
}
