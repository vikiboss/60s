import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { domainToASCII, domainToUnicode } from 'node:url'

import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchWithTimeout } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const WHOIS_CACHE_TTL = 30 * 60 * 1000
const RDAP_BOOTSTRAP_TTL = 24 * 60 * 60 * 1000
const IANA_SERVER_TTL = 24 * 60 * 60 * 1000
const TOTAL_TIMEOUT_MS = 12000
const RDAP_BOOTSTRAP_TIMEOUT_MS = 4000
const RDAP_TIMEOUT_MS = 6000
const WHOIS_IANA_TIMEOUT_MS = 3000
const WHOIS_TIMEOUT_MS = 8000
const MAX_WHOIS_LENGTH = 512 * 1024
const RDAP_BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json'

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
  registrar: ['registrar', 'registrar name', 'sponsoring registrar', 'registrar organization', 'authorized agency'],
  registrantName: ['registrant name', 'registrant'],
  registrantOrg: ['registrant organization', 'registrant org', 'organisation'],
  registrantEmail: ['registrant email', 'registrant contact email'],
  registrantCountry: ['registrant country', 'registrant country/economy'],
  created: [
    'creation date',
    'created',
    'created on',
    'registered',
    'registered date',
    'registration time',
    'registration date',
  ],
  updated: ['updated date', 'updated', 'last updated', 'last updated date', 'modified', 'changed'],
  expires: ['registry expiry date', 'expiration date', 'expiry date', 'expires', 'expires on', 'expiration time'],
  dnssec: ['dnssec', 'dnssec status'],
  status: ['domain status', 'status'],
  nameserver: ['name server', 'dns', 'nserver', 'host name'],
} as const

type WhoisFieldGroup = keyof typeof WHOIS_FIELD_MAP
const WHOIS_FIELD_GROUPS = new Map<string, WhoisFieldGroup>()
for (const group of Object.keys(WHOIS_FIELD_MAP) as WhoisFieldGroup[]) {
  for (const key of WHOIS_FIELD_MAP[group]) WHOIS_FIELD_GROUPS.set(key, group)
}

const WHOIS_QUERY_TEMPLATES: Record<string, (domain: string) => string> = {
  de: (domain) => `-T dn ${domain}\r\n`,
  jp: (domain) => `${domain}/e\r\n`,
}

const WHOIS_NOT_FOUND_PATTERN =
  /no match|no data found|no entries found|no object found|no such domain|domain not found|not registered|does not exist|status:\s*(?:free|available)|^not found\b/im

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

type WhoisDetails = Omit<z.infer<typeof WhoisSchema>, 'domain' | 'unicodeDomain' | 'punycodeDomain'>

interface DomainProfile {
  ascii: string
  unicode: string
  tld: string
}

interface WhoisEndpoint {
  host: string
  port: number
}

interface WhoisDetailsInput {
  status?: string[]
  registrar?: string
  registrant?: Partial<WhoisDetails['registrant']>
  nameservers?: string[]
  isDnssec?: boolean
  created?: string
  updated?: string
  expires?: string
  createdAt?: number
  updatedAt?: number
  expiresAt?: number
}

interface ParsedDate {
  text: string
  timestamp: number
}

type RdapBootstrap = Record<string, string[]>

function normalizeDomain(input: string) {
  const source = input.trim().replace(/\.+$/, '').toLowerCase()
  if (!source) return null
  const ascii = domainToASCII(source)
  if (!ascii || ascii.length > 253) return null
  const labels = ascii.split('.')
  if (labels.length < 2) return null
  const tld = labels.at(-1) ?? ''
  if (!/[a-z]/.test(tld)) return null
  if (!labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null
  return { ascii, unicode: (domainToUnicode(ascii) || ascii).toLowerCase() }
}

export function isValidDomain(domain: string) {
  return normalizeDomain(domain) !== null
}

function extractRootDomain(domain: string) {
  const parts = domain.split('.')
  if (parts.length <= 2) return domain
  const lastTwo = parts.slice(-2).join('.')
  return SECOND_LEVEL_TLDS.has(lastTwo) ? parts.slice(-3).join('.') : lastTwo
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

function parseDateValue(value: unknown): ParsedDate {
  if (!value) return { text: '', timestamp: 0 }
  const source = String(value).trim()
  const dateOnly = source.match(/^(\d{4})[./-]\s*(\d{1,2})[./-]\s*(\d{1,2})\.?$/)
  if (dateOnly) {
    const normalized = `${dateOnly[1]}-${dateOnly[2].padStart(2, '0')}-${dateOnly[3].padStart(2, '0')}`
    const parsed = dayjs.tz(normalized, TZ_SHANGHAI)
    return { text: parsed.format(DATETIME_FORMAT), timestamp: parsed.valueOf() }
  }
  const normalized = source.replace(/\((JST|KST)\)$/i, '+09:00').replace(/\((UTC|GMT)\)$/i, '+00:00')
  const parsed = dayjs(normalized)
  if (!parsed.isValid()) return { text: '', timestamp: 0 }
  return {
    text: parsed.tz(TZ_SHANGHAI).format(DATETIME_FORMAT),
    timestamp: parsed.valueOf(),
  }
}

function buildDetails(input: WhoisDetailsInput): WhoisDetails {
  const createdAt = input.createdAt ?? 0
  const duration = createdAt ? Math.max(0, Math.floor((Date.now() - createdAt) / 1000)) : 0

  return {
    status: input.status ?? [],
    registrar: input.registrar ?? '',
    registrant: {
      name: input.registrant?.name ?? '',
      organization: input.registrant?.organization ?? '',
      email: input.registrant?.email ?? '',
      country: input.registrant?.country ?? '',
    },
    nameservers: input.nameservers ?? [],
    isDnssec: input.isDnssec ?? false,
    created: input.created ?? '',
    updated: input.updated ?? '',
    expires: input.expires ?? '',
    createdAt,
    updatedAt: input.updatedAt ?? 0,
    expiresAt: input.expiresAt ?? 0,
    duration,
    durationText: duration ? formatDuration(duration) : '',
  }
}

function mergeWhois(primary: WhoisDetails, fallback: WhoisDetails): WhoisDetails {
  const created = primary.createdAt ? primary : fallback
  const updated = primary.updatedAt ? primary : fallback
  const expires = primary.expiresAt ? primary : fallback

  return buildDetails({
    status: primary.status.length ? primary.status : fallback.status,
    registrar: primary.registrar || fallback.registrar,
    registrant: {
      name: primary.registrant.name || fallback.registrant.name,
      organization: primary.registrant.organization || fallback.registrant.organization,
      email: primary.registrant.email || fallback.registrant.email,
      country: primary.registrant.country || fallback.registrant.country,
    },
    nameservers: primary.nameservers.length ? primary.nameservers : fallback.nameservers,
    isDnssec: primary.isDnssec || fallback.isDnssec,
    created: created.created,
    updated: updated.updated,
    expires: expires.expires,
    createdAt: created.createdAt,
    updatedAt: updated.updatedAt,
    expiresAt: expires.expiresAt,
  })
}

function needsSupplement(details: WhoisDetails) {
  return !details.registrar || !details.createdAt || details.nameservers.length === 0
}

function composeWhois(profile: DomainProfile, details: WhoisDetails): z.infer<typeof WhoisSchema> {
  const isIdn = profile.unicode !== profile.ascii
  return {
    domain: (isIdn ? profile.unicode : profile.ascii).toUpperCase(),
    unicodeDomain: isIdn ? profile.unicode : '',
    punycodeDomain: isIdn ? profile.ascii : '',
    ...details,
  }
}

function timeoutRemaining(deadline: number, maxMs: number): number {
  const remaining = deadline - Date.now()
  if (remaining <= 0) throw new Error('WHOIS 查询超时')
  return Math.min(remaining, maxMs)
}

function normalizeNameserver(value: string): string {
  return value.trim().split(/\s+/)[0]?.toLowerCase().replace(/\.+$/, '') ?? ''
}

function parseDnssec(values: string[]): boolean {
  let signed = false
  for (const value of values) {
    const normalized = value.trim().toLowerCase()
    if (!normalized) continue
    if (
      normalized.includes('unsigned') ||
      normalized.includes('未签名') ||
      normalized.includes('未簽名') ||
      normalized.includes('미서명') ||
      /^(no|false|0)$/i.test(normalized)
    ) {
      continue
    }
    if (
      normalized.includes('signed') ||
      normalized.includes('已签名') ||
      normalized.includes('서명') ||
      /^(yes|true|1)$/i.test(normalized)
    ) {
      signed = true
    }
  }
  return signed
}

function parseRawWhois(raw: string): WhoisDetails {
  const fieldData: Record<string, string> = {}
  const status: string[] = []
  const nameservers: string[] = []
  const dnssecValues: string[] = []

  for (const line of raw.replace(/\r/g, '').split('\n')) {
    const bracketMatch = line.match(/^\s*\[([^\]]+)\]\s*:?\s*(.*)$/)
    let key = ''
    let value = ''
    if (bracketMatch) {
      key = bracketMatch[1].trim().toLowerCase()
      value = bracketMatch[2].trim()
    } else {
      const colonIndex = line.indexOf(':')
      if (colonIndex === -1) continue
      key = line.slice(0, colonIndex).trim().toLowerCase()
      value = line.slice(colonIndex + 1).trim()
    }
    if (!key || !value) continue

    const group = WHOIS_FIELD_GROUPS.get(key)
    if (group === 'status') {
      const statusValue = value.split(/\s+/)[0]
      if (statusValue && !status.includes(statusValue)) status.push(statusValue)
      continue
    }
    if (group === 'nameserver') {
      const ns = normalizeNameserver(value)
      if (ns && !nameservers.includes(ns)) nameservers.push(ns)
      continue
    }
    if (group === 'dnssec') {
      dnssecValues.push(value)
      continue
    }
    if (!fieldData[key]) fieldData[key] = value
  }

  const findField = (group: WhoisFieldGroup) => WHOIS_FIELD_MAP[group].map((key) => fieldData[key]).find(Boolean)
  const created = parseDateValue(findField('created'))
  const updated = parseDateValue(findField('updated'))
  const expires = parseDateValue(findField('expires'))

  return buildDetails({
    status,
    registrar: findField('registrar') || '',
    registrant: {
      name: findField('registrantName') || '',
      organization: findField('registrantOrg') || '',
      email: findField('registrantEmail') || '',
      country: findField('registrantCountry') || '',
    },
    nameservers,
    isDnssec: parseDnssec(dnssecValues),
    created: created.text,
    updated: updated.text,
    expires: expires.text,
    createdAt: created.timestamp,
    updatedAt: updated.timestamp,
    expiresAt: expires.timestamp,
  })
}

function parseIanaWhoisServer(raw: string): WhoisEndpoint | undefined {
  const whoisHost = raw.match(/^whois:\s*([^\s#]+)/im)?.[1]
  const referHost = raw.match(/^refer:\s*([^\s#]+)/im)?.[1]
  const host = (whoisHost || (referHost && referHost !== 'whois.iana.org' ? referHost : ''))
    .trim()
    .replace(/\.+$/, '')
    .toLowerCase()
  if (!host || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) || !host.includes('.')) return undefined
  return { host, port: 43 }
}

function parseWhoisReferral(raw: string): WhoisEndpoint | undefined {
  const match = raw.match(
    /^(?:ReferralServer|Registrar WHOIS Server|Registrar Whois Server|Whois Server|WHOIS Server):\s*(\S+)/im,
  )
  if (!match) return undefined
  const value = match[1].trim()
  if (!value || /^https?:\/\//i.test(value)) return undefined
  const authority = value.replace(/^(?:r?whois:\/\/)/i, '').split('/')[0]
  const [hostPart, portPart] = authority.split(':')
  const host = hostPart?.replace(/\.+$/, '').toLowerCase()
  if (!host || !/^[a-z0-9.-]+$/.test(host) || !host.includes('.')) return undefined
  const port = portPart ? Number(portPart) : 43
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined
  return { host, port }
}

function buildWhoisQuery(tld: string, domain: string): string {
  const template = WHOIS_QUERY_TEMPLATES[tld]
  return template ? template(domain) : `${domain}\r\n`
}

async function queryWhoisHost(host: string, port: number, payload: string, timeoutMs: number): Promise<string> {
  if (timeoutMs <= 0) throw new Error('WHOIS 查询超时')
  const { connect } = await import('node:net')

  return new Promise<string>((resolve, reject) => {
    const socket = connect({ host, port })
    let data = ''
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      socket.destroy()
      if (error) reject(error)
      else resolve(data)
    }

    timer = setTimeout(() => finish(new Error('WHOIS 查询超时')), timeoutMs)
    socket.setEncoding('utf8')
    socket.on('connect', () => socket.write(payload))
    socket.on('data', (chunk: string) => {
      data += chunk
      if (data.length > MAX_WHOIS_LENGTH) finish(new Error('WHOIS 响应过大'))
    })
    socket.on('error', (error) => finish(error))
    socket.on('close', () => finish())
  })
}

function resolveWhoisEndpoint(tld: string, timeoutMs: number): Promise<WhoisEndpoint | null> {
  return withCache(`whois:iana:${tld}`, IANA_SERVER_TTL, async () => {
    const raw = await queryWhoisHost('whois.iana.org', 43, `${tld}\r\n`, timeoutMs)
    return parseIanaWhoisServer(raw) ?? null
  })
}

async function fetchWhoisRaw(profile: DomainProfile, deadline: number): Promise<WhoisDetails> {
  const endpoint = await resolveWhoisEndpoint(profile.tld, timeoutRemaining(deadline, WHOIS_IANA_TIMEOUT_MS))
  if (!endpoint) throw new HTTPException(404, { message: `域名 ${profile.unicode} 未找到或未注册` })

  const raw = await queryWhoisHost(
    endpoint.host,
    endpoint.port,
    buildWhoisQuery(profile.tld, profile.ascii),
    timeoutRemaining(deadline, WHOIS_TIMEOUT_MS),
  )
  if (WHOIS_NOT_FOUND_PATTERN.test(raw)) {
    throw new HTTPException(404, { message: `域名 ${profile.unicode} 未找到或未注册` })
  }

  let details = parseRawWhois(raw)
  if (needsSupplement(details)) {
    const referral = parseWhoisReferral(raw)
    if (referral && referral.host !== endpoint.host) {
      try {
        const referralRaw = await queryWhoisHost(
          referral.host,
          referral.port,
          `${profile.ascii}\r\n`,
          timeoutRemaining(deadline, WHOIS_TIMEOUT_MS),
        )
        if (!WHOIS_NOT_FOUND_PATTERN.test(referralRaw)) {
          details = mergeWhois(details, parseRawWhois(referralRaw))
        }
      } catch {
        // 转介查询失败时保留注册局数据
      }
    }
  }

  return details
}

function findRdapEntity(entities: unknown, role: string): any | undefined {
  const queue = Array.isArray(entities) ? [...entities] : []
  const visited = new Set<unknown>()

  for (let index = 0; index < queue.length && visited.size < 100; index++) {
    const entity = queue[index]
    if (!entity || typeof entity !== 'object' || visited.has(entity)) continue
    visited.add(entity)
    const roles = Array.isArray(entity.roles) ? entity.roles.map((item: unknown) => String(item).toLowerCase()) : []
    if (roles.includes(role)) return entity
    if (Array.isArray(entity.entities)) queue.push(...entity.entities)
  }

  return undefined
}

function getVcardProps(entity: any): unknown[] {
  const vcard = entity?.vcardArray?.[1]
  return Array.isArray(vcard) ? vcard : []
}

function getVcardValue(props: unknown[], names: string[]): string {
  for (const prop of props) {
    if (!Array.isArray(prop)) continue
    if (!names.includes(String(prop[0] ?? '').toLowerCase())) continue
    const value = prop[3]
    if (Array.isArray(value)) {
      const text = value
        .map((item) => String(item ?? '').trim())
        .filter(Boolean)
        .join(', ')
      if (text) return text
    } else if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return ''
}

function extractRdapContact(entities: unknown): WhoisDetails['registrant'] {
  const registrant = findRdapEntity(entities, 'registrant')
  const props = getVcardProps(registrant)
  let country = ''
  for (const prop of props) {
    if (!Array.isArray(prop) || String(prop[0] ?? '').toLowerCase() !== 'adr') continue
    const value = prop[3]
    if (Array.isArray(value) && value[6]) {
      country = String(value[6]).trim()
      if (country) break
    }
  }

  return {
    name: getVcardValue(props, ['fn']),
    organization: getVcardValue(props, ['org']),
    email: getVcardValue(props, ['email']),
    country,
  }
}

function extractRdapRegistrar(entities: unknown): string {
  const registrar = findRdapEntity(entities, 'registrar')
  if (!registrar) return ''
  return getVcardValue(getVcardProps(registrar), ['fn']) || String(registrar.handle ?? '').trim()
}

function parseRdap(data: any): WhoisDetails {
  const events = new Map<string, string>()
  for (const event of Array.isArray(data?.events) ? data.events : []) {
    const action = String(event?.eventAction ?? '').toLowerCase()
    const date = String(event?.eventDate ?? '')
    if (action && date && !events.has(action)) events.set(action, date)
  }

  const createdAt = parseDateValue(events.get('registration'))
  const updatedAt = parseDateValue(
    events.get('last changed') ?? events.get('last update of rdap database') ?? events.get('last update'),
  )
  const expiresAt = parseDateValue(events.get('expiration'))

  const status: string[] = []
  for (const item of Array.isArray(data?.status) ? data.status : []) {
    const value = String(item ?? '').trim()
    if (value && !status.includes(value)) status.push(value)
  }

  const nameservers: string[] = []
  for (const item of Array.isArray(data?.nameservers) ? data.nameservers : []) {
    const value = normalizeNameserver(String(item?.ldhName ?? item?.unicodeName ?? ''))
    if (value && !nameservers.includes(value)) nameservers.push(value)
  }

  return buildDetails({
    status,
    registrar: extractRdapRegistrar(data?.entities),
    registrant: extractRdapContact(data?.entities),
    nameservers,
    isDnssec: Boolean(data?.secureDNS?.delegationSigned ?? false),
    created: createdAt.text,
    updated: updatedAt.text,
    expires: expiresAt.text,
    createdAt: createdAt.timestamp,
    updatedAt: updatedAt.timestamp,
    expiresAt: expiresAt.timestamp,
  })
}

async function fetchRdapBootstrap(): Promise<RdapBootstrap> {
  const data = await fetchJson<{ services?: [string[], string[]][] }>(
    RDAP_BOOTSTRAP_URL,
    { headers: { Accept: 'application/json' } },
    RDAP_BOOTSTRAP_TIMEOUT_MS,
  )
  const bootstrap: RdapBootstrap = {}

  for (const service of data?.services ?? []) {
    if (!Array.isArray(service)) continue
    const [tlds, urls] = service
    if (!Array.isArray(tlds) || !Array.isArray(urls)) continue
    const endpoints = [
      ...new Set(
        urls
          .map((url) => String(url).trim())
          .filter((url) => /^https?:\/\//i.test(url))
          .map((url) => (url.endsWith('/') ? url : `${url}/`)),
      ),
    ].sort((a, b) => Number(b.startsWith('https://')) - Number(a.startsWith('https://')))
    if (!endpoints.length) continue
    for (const tld of tlds) {
      const key = String(tld).toLowerCase()
      if (key) bootstrap[key] = endpoints
    }
  }

  return bootstrap
}

function getRdapBootstrap() {
  return withCache('whois:rdap-bootstrap', RDAP_BOOTSTRAP_TTL, fetchRdapBootstrap)
}

async function fetchRdap(profile: DomainProfile, deadline: number): Promise<WhoisDetails | undefined> {
  const bootstrap = await getRdapBootstrap().catch(() => undefined)
  const endpoints = bootstrap?.[profile.tld]
  if (!endpoints?.length) return undefined

  let lastError: unknown
  for (const endpoint of endpoints.slice(0, 3)) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    try {
      const response = await fetchWithTimeout(
        `${endpoint}domain/${encodeURIComponent(profile.ascii)}`,
        { headers: { Accept: 'application/rdap+json' } },
        Math.min(RDAP_TIMEOUT_MS, remaining),
      )
      if (response.status === 404) {
        throw new HTTPException(404, { message: `域名 ${profile.unicode} 未找到或未注册` })
      }
      if (!response.ok) throw new Error(`RDAP ${response.status}`)
      return parseRdap(await response.json())
    } catch (error) {
      if (error instanceof HTTPException && error.status === 404) throw error
      lastError = error
    }
  }

  if (lastError) throw lastError
  return undefined
}

async function fetchWhoisInfo(profile: DomainProfile): Promise<z.infer<typeof WhoisSchema>> {
  const deadline = Date.now() + TOTAL_TIMEOUT_MS
  let rdap: WhoisDetails | undefined

  try {
    rdap = await fetchRdap(profile, deadline)
  } catch (error) {
    if (error instanceof HTTPException && error.status === 404) throw error
  }

  if (rdap) {
    if (!needsSupplement(rdap)) return composeWhois(profile, rdap)
    try {
      const raw = await fetchWhoisRaw(profile, deadline)
      return composeWhois(profile, mergeWhois(rdap, raw))
    } catch {
      return composeWhois(profile, rdap)
    }
  }

  return composeWhois(profile, await fetchWhoisRaw(profile, deadline))
}

export async function getWhois(domain: string, forceUpdate = false) {
  const normalized = normalizeDomain(domain)
  if (!normalized) {
    throw new HTTPException(400, { message: '无效的域名，例如：example.com' })
  }

  const ascii = extractRootDomain(normalized.ascii)
  const profile: DomainProfile = {
    ascii,
    unicode: (domainToUnicode(ascii) || ascii).toLowerCase(),
    tld: ascii.slice(ascii.lastIndexOf('.') + 1),
  }

  try {
    return await withCache(`whois:${profile.ascii}`, WHOIS_CACHE_TTL, () => fetchWhoisInfo(profile), forceUpdate)
  } catch (error) {
    if (error instanceof HTTPException) throw error
    throw new HTTPException(502, { message: 'WHOIS 查询失败' })
  }
}
