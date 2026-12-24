import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import whois from 'whois-raw'

import { withCache } from '../lib/cache.ts'
import { USER_AGENT } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const WEB_TIMEOUT_MS = 8000
const WHOIS_TIMEOUT_MS = 10000
const WHOIS_FOLLOW = 2

const SECOND_LEVEL_TLDS = new Set([
  'co.uk',
  'org.uk',
  'me.uk',
  'ac.uk',
  'gov.uk',
  'ltd.uk',
  'plc.uk',
  'net.uk',
  'sch.uk',
  'com.au',
  'net.au',
  'org.au',
  'edu.au',
  'gov.au',
  'asn.au',
  'id.au',
  'com.cn',
  'net.cn',
  'org.cn',
  'gov.cn',
  'edu.cn',
  'ac.cn',
  'com.tw',
  'net.tw',
  'org.tw',
  'edu.tw',
  'gov.tw',
  'idv.tw',
  'co.jp',
  'or.jp',
  'ne.jp',
  'ac.jp',
  'ad.jp',
  'ed.jp',
  'go.jp',
  'gr.jp',
  'lg.jp',
  'com.hk',
  'net.hk',
  'org.hk',
  'edu.hk',
  'gov.hk',
  'idv.hk',
  'co.kr',
  'or.kr',
  'ne.kr',
  'ac.kr',
  're.kr',
  'go.kr',
  'com.sg',
  'net.sg',
  'org.sg',
  'edu.sg',
  'gov.sg',
  'per.sg',
  'co.nz',
  'net.nz',
  'org.nz',
  'govt.nz',
  'ac.nz',
  'school.nz',
  'geek.nz',
  'gen.nz',
  'kiwi.nz',
  'maori.nz',
  'com.br',
  'net.br',
  'org.br',
  'gov.br',
  'edu.br',
  'art.br',
  'com.mx',
  'net.mx',
  'org.mx',
  'edu.mx',
  'gob.mx',
  'co.in',
  'net.in',
  'org.in',
  'gen.in',
  'firm.in',
  'ind.in',
  'ac.in',
  'edu.in',
  'res.in',
  'gov.in',
  'mil.in',
  'nic.in',
  'com.ru',
  'net.ru',
  'org.ru',
  'pp.ru',
  'co.za',
  'net.za',
  'org.za',
  'edu.za',
  'gov.za',
  'com.de',
  'co.il',
  'org.il',
  'net.il',
  'ac.il',
  'gov.il',
  'muni.il',
  'idf.il',
])

const WHOIS_FIELD_MAP = {
  registrar: ['registrar', 'registrar name', 'sponsoring registrar', 'registrar organization'],
  registrantName: ['registrant name', 'registrant'],
  registrantOrg: ['registrant organization', 'registrant org'],
  registrantEmail: ['registrant email', 'registrant contact email'],
  registrantCountry: ['registrant country', 'registrant country/economy'],
  created: ['creation date', 'created', 'registration time', 'registered', 'created on'],
  updated: ['updated date', 'updated', 'last updated', 'modified'],
  expires: ['registry expiry date', 'expiration date', 'expiry date', 'expires', 'expiration time'],
  dnssec: ['dnssec', 'dnssec status'],
  status: ['domain status', 'status'],
  nameserver: ['name server', 'dns', 'nserver'],
} as const

export const WhoisSchema = z.object({
  domain: z.string(),
  unicodeDomain: z.string(),
  punycodeDomain: z.string(),
  status: z.array(z.string()),
  registrar: z.string(),
  registrant: z.object({
    name: z.string(),
    organization: z.string(),
    email: z.string(),
    country: z.string(),
  }),
  nameservers: z.array(z.string()),
  isDnssec: z.boolean(),
  created: z.string(),
  updated: z.string(),
  expires: z.string(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  expiresAt: z.number().int(),
  duration: z.number().int(),
  durationText: z.string(),
})

function toPunycode(domain: string) {
  try {
    return new URL(`http://${domain}`).hostname
  } catch {
    return domain.toLowerCase()
  }
}

function decodePunycode(input: string): string {
  const base = 36
  const tMin = 1
  const tMax = 26
  const skew = 38
  const damp = 700
  const initialBias = 72
  const initialN = 128
  const delimiter = '-'
  const output: number[] = []
  let bias = initialBias
  let n = initialN
  let basicLength = input.lastIndexOf(delimiter)
  if (basicLength < 0) basicLength = 0
  for (let i = 0; i < basicLength; i++) output.push(input.charCodeAt(i))
  let i = 0
  let inputIndex = basicLength > 0 ? basicLength + 1 : 0

  while (inputIndex < input.length) {
    const oldI = i
    let w = 1
    for (let k = base; ; k += base) {
      if (inputIndex >= input.length) throw new Error('Invalid input')
      const c = input.charCodeAt(inputIndex++)
      let digit: number
      if (c >= 48 && c <= 57) digit = c - 22
      else if (c >= 65 && c <= 90) digit = c - 65
      else if (c >= 97 && c <= 122) digit = c - 97
      else throw new Error('Invalid character')
      i += digit * w
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias
      if (digit < t) break
      w *= base - t
    }
    const outLen = output.length + 1
    let delta = oldI === 0 ? Math.floor(i / damp) : Math.floor((i - oldI) / 2)
    delta += Math.floor(delta / outLen)
    let k = 0
    while (delta > ((base - tMin) * tMax) / 2) {
      delta = Math.floor(delta / (base - tMin))
      k += base
    }
    bias = k + Math.floor(((base - tMin + 1) * delta) / (delta + skew))
    n += Math.floor(i / outLen)
    i = i % outLen
    output.splice(i, 0, n)
    i++
  }

  return String.fromCodePoint(...output)
}

function toUnicode(domain: string) {
  if (!domain.includes('xn--')) return domain
  try {
    return domain
      .split('.')
      .map((part) => {
        if (!part.toLowerCase().startsWith('xn--')) return part
        try {
          return decodePunycode(part.slice(4))
        } catch {
          return part
        }
      })
      .join('.')
  } catch {
    return domain
  }
}

function extractRootDomain(domain: string) {
  const cleanDomain = domain
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0]
    .toLowerCase()
  const parts = cleanDomain.split('.')
  if (parts.length <= 2) return cleanDomain
  const lastTwo = `${parts.at(-2)}.${parts.at(-1)}`
  return SECOND_LEVEL_TLDS.has(lastTwo) ? parts.slice(-3).join('.') : parts.slice(-2).join('.')
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  const years = Math.floor(days / 365)
  const remainingDays = days % 365
  if (years > 0) return remainingDays > 0 ? `${years} 年 ${remainingDays} 天` : `${years} 年`
  if (days > 0) return `${days} 天`
  if (hours > 0) return `${hours} 小时`
  if (minutes > 0) return `${minutes} 分钟`
  return `${seconds} 秒`
}

function formatDate(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : dayjs(date).tz(TZ_SHANGHAI).format(DATETIME_FORMAT)
}

function parseRawWhois(raw: string, domain: string) {
  const fieldData: Record<string, string> = {}
  const status: string[] = []
  const nameservers: string[] = []

  for (const line of raw.split('\n')) {
    const colonIndex = line.indexOf(':')
    if (colonIndex === -1) continue
    const key = line.slice(0, colonIndex).trim().toLowerCase()
    const value = line.slice(colonIndex + 1).trim()
    if (!key || !value) continue
    if (WHOIS_FIELD_MAP.status.includes(key as any)) {
      const statusValue = value.split(/\s+/)[0]
      if (statusValue && !status.includes(statusValue)) status.push(statusValue)
      continue
    }
    if (WHOIS_FIELD_MAP.nameserver.includes(key as any)) {
      const ns = value.toLowerCase()
      if (!nameservers.includes(ns)) nameservers.push(ns)
      continue
    }
    if (!fieldData[key]) fieldData[key] = value
  }

  const findField = (keys: readonly string[]) => keys.map((key) => fieldData[key]).find(Boolean)
  const parseDate = (value: string | undefined) => {
    if (!value) return { formatted: '', timestamp: 0 }
    const date = new Date(value)
    return Number.isNaN(date.getTime())
      ? { formatted: '', timestamp: 0 }
      : { formatted: dayjs(date).tz(TZ_SHANGHAI).format(DATETIME_FORMAT), timestamp: date.getTime() }
  }
  const createdDate = parseDate(findField(WHOIS_FIELD_MAP.created))
  const updatedDate = parseDate(findField(WHOIS_FIELD_MAP.updated))
  const expiresDate = parseDate(findField(WHOIS_FIELD_MAP.expires))
  const duration = createdDate.timestamp ? Math.floor((Date.now() - createdDate.timestamp) / 1000) : 0
  const lowerDomain = domain.toLowerCase()
  const unicodeDomain = toUnicode(lowerDomain)
  const isPunycode = lowerDomain.includes('xn--')

  return {
    domain: isPunycode ? unicodeDomain.toUpperCase() : domain.toUpperCase(),
    unicodeDomain: isPunycode ? unicodeDomain : '',
    punycodeDomain: isPunycode ? lowerDomain : '',
    status,
    registrar: findField(WHOIS_FIELD_MAP.registrar) || '',
    registrant: {
      name: findField(WHOIS_FIELD_MAP.registrantName) || '',
      organization: findField(WHOIS_FIELD_MAP.registrantOrg) || '',
      email: findField(WHOIS_FIELD_MAP.registrantEmail) || '',
      country: findField(WHOIS_FIELD_MAP.registrantCountry) || '',
    },
    nameservers,
    isDnssec: (() => {
      const value = findField(WHOIS_FIELD_MAP.dnssec)
      return Boolean(value && !/^(unsigned|no|false|0)$/i.test(value))
    })(),
    created: createdDate.formatted,
    updated: updatedDate.formatted,
    expires: expiresDate.formatted,
    createdAt: createdDate.timestamp,
    updatedAt: updatedDate.timestamp,
    expiresAt: expiresDate.timestamp,
    duration,
    durationText: duration ? formatDuration(duration) : '',
  }
}

function fetchWhoisRaw(rootDomain: string) {
  return new Promise<z.infer<typeof WhoisSchema>>((resolve, reject) => {
    whois.lookup(rootDomain, { follow: WHOIS_FOLLOW, timeout: WHOIS_TIMEOUT_MS }, (err: Error | null, data: string) => {
      if (err) return reject(err)
      if (!data || /No match for|NOT FOUND|No Data Found/i.test(data)) {
        return reject(new HTTPException(404, { message: `域名 ${rootDomain} 未找到或未注册` }))
      }
      try {
        resolve(parseRawWhois(data, rootDomain))
      } catch (error: any) {
        reject(error)
      }
    })
  })
}

function extractContact(entities: any[] | undefined) {
  const result = { name: '', organization: '', email: '', country: '' }
  const registrant = entities?.find((entity) => entity.roles?.includes('registrant'))
  const vcard = registrant?.vcardArray?.[1]
  if (!vcard) return result
  for (const prop of vcard) {
    if (!Array.isArray(prop)) continue
    const [propName, , , value] = prop
    if (propName === 'fn' && typeof value === 'string') result.name = value.trim()
    else if (propName === 'org' && typeof value === 'string') result.organization = value.trim()
    else if (propName === 'adr' && Array.isArray(value) && value[6]) result.country = String(value[6]).trim()
  }
  return result
}

function extractRegistrar(entities: any[] | undefined) {
  const registrar = entities?.find((entity) => entity.roles?.includes('registrar'))
  if (!registrar) return ''
  const fnProp = registrar.vcardArray?.[1]?.find((prop: any) => Array.isArray(prop) && prop[0] === 'fn')
  if (fnProp && typeof fnProp[3] === 'string') return fnProp[3]
  return registrar.handle || ''
}

async function fetchRdap(rootDomain: string) {
  const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(rootDomain)}`, {
    headers: { Accept: 'application/rdap+json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(WEB_TIMEOUT_MS),
  })

  if (response.status === 404) throw new HTTPException(404, { message: `域名 ${rootDomain} 未找到或未注册` })
  if (!response.ok) throw new HTTPException(502, { message: `RDAP 查询失败: ${response.status}` })

  const data: any = await response.json()
  const events = new Map((data.events ?? []).map((event: any) => [event.eventAction, event.eventDate]))
  const createdAt = events.get('registration') as string | undefined
  const updatedAt = (events.get('last changed') || events.get('last update of RDAP database')) as string | undefined
  const expiresAt = events.get('expiration') as string | undefined
  const ldhName = String(data.ldhName ?? '')
  const unicodeDomain = data.unicodeName || toUnicode(ldhName)
  const isPunycode = ldhName !== unicodeDomain
  const createdTimestamp = createdAt ? new Date(createdAt).getTime() || 0 : 0
  const updatedTimestamp = updatedAt ? new Date(updatedAt).getTime() || 0 : 0
  const expiresTimestamp = expiresAt ? new Date(expiresAt).getTime() || 0 : 0
  const duration = createdTimestamp ? Math.floor((Date.now() - createdTimestamp) / 1000) : 0

  return {
    domain: ldhName,
    unicodeDomain: isPunycode ? unicodeDomain : '',
    punycodeDomain: isPunycode ? ldhName : '',
    status: data.status || [],
    registrar: extractRegistrar(data.entities),
    registrant: extractContact(data.entities),
    nameservers: (data.nameservers ?? []).map((ns: any) => String(ns.ldhName ?? '').toLowerCase()),
    isDnssec: Boolean(data.secureDNS?.delegationSigned ?? false),
    created: formatDate(createdAt),
    updated: formatDate(updatedAt),
    expires: formatDate(expiresAt),
    createdAt: createdTimestamp,
    updatedAt: updatedTimestamp,
    expiresAt: expiresTimestamp,
    duration,
    durationText: duration ? formatDuration(duration) : '',
  }
}

async function fetchWhoisInfo(domain: string) {
  const punycodeDomain = toPunycode(domain)
  const rootDomain = extractRootDomain(punycodeDomain)

  try {
    const result = await fetchRdap(rootDomain)
    if (!result.registrar || !result.created || result.nameservers.length === 0) {
      try {
        const rawResult = await fetchWhoisRaw(rootDomain)
        if (!result.registrar) result.registrar = rawResult.registrar
        if (!result.created) {
          result.created = rawResult.created
          result.createdAt = rawResult.createdAt
          result.duration = rawResult.duration
          result.durationText = rawResult.durationText
        }
        if (!result.expires) {
          result.expires = rawResult.expires
          result.expiresAt = rawResult.expiresAt
        }
        if (!result.registrant.name) result.registrant.name = rawResult.registrant.name
        if (!result.registrant.organization) result.registrant.organization = rawResult.registrant.organization
        if (!result.registrant.email) result.registrant.email = rawResult.registrant.email
        if (!result.registrant.country) result.registrant.country = rawResult.registrant.country
        if (result.nameservers.length === 0) result.nameservers = rawResult.nameservers
      } catch {
        // 忽略补充失败
      }
    }
    return result
  } catch (error) {
    if (error instanceof HTTPException && error.status === 404) throw error
    const result = await fetchWhoisRaw(rootDomain).catch((rawError) => {
      throw rawError instanceof HTTPException ? rawError : new HTTPException(502, { message: 'WHOIS 查询失败' })
    })
    const unicodeDomain = toUnicode(rootDomain)
    if (rootDomain !== unicodeDomain) {
      result.unicodeDomain = unicodeDomain
      result.punycodeDomain = rootDomain
      result.domain = unicodeDomain
    }
    return result
  }
}

export async function getWhois(domain: string) {
  if (!/^[a-zA-Z0-9\u00a1-\uffff-]+(\.[a-zA-Z0-9\u00a1-\uffff-]+)+$/.test(domain)) {
    throw new HTTPException(400, { message: '无效的域名' })
  }

  const rootDomain = extractRootDomain(toPunycode(domain))
  try {
    return await withCache(`whois:${rootDomain.toLowerCase()}`, 5 * 60 * 1000, () => fetchWhoisInfo(domain))
  } catch (error: any) {
    if (error instanceof HTTPException) throw error
    throw new HTTPException(502, { message: error?.message || 'WHOIS 查询失败' })
  }
}
