import { z } from '@hono/zod-openapi'

import { fetchJson, fetchText } from '../lib/fetch.ts'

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

function getClientIP(headers: Headers): string {
  const fields = ['cf-connecting-ip', 'x-forwarded-for', 'x-real-ip', 'x-client-ip', 'x-real-client-ip']

  for (const field of fields) {
    const value = headers.get(field)?.trim()
    if (!value) continue

    const first = value.split(',')[0]?.trim()
    if (first) return first
  }

  return ''
}

function isLocalIP(ip: string): boolean {
  if (!ip) return false
  if (ip === '::1' || ip === '127.0.0.1' || ip === 'localhost' || ip.startsWith('::ffff:127.')) return true
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true

  if (ip.startsWith('172.')) {
    const secondOctet = Number.parseInt(ip.split('.')[1] ?? '', 10)
    return secondOctet >= 16 && secondOctet <= 31
  }

  return false
}

async function getPublicIP(): Promise<string> {
  for (const service of ['https://api.ipify.org?format=text', 'https://ifconfig.me/ip', 'https://icanhazip.com']) {
    try {
      const ip = (await fetchText(service, {}, 1500)).trim()
      if (ip && !isLocalIP(ip)) return ip
    } catch {
      // 尝试下一个服务
    }
  }

  return ''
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

export async function getIpInfo(inputIp: string | undefined, headers: Headers) {
  let ip = inputIp || getClientIP(headers)

  if (!inputIp && (!ip || isLocalIP(ip))) {
    const publicIP = await getPublicIP()
    if (publicIP) ip = publicIP
  }

  return fetchIpInfo(ip)
}
