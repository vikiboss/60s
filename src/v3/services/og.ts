import { z } from '@hono/zod-openapi'
import { load } from 'cheerio'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { USER_AGENT } from '../lib/fetch.ts'

const OG_CACHE_TTL = 10 * 60 * 1000
const MAX_HTML_BYTES = 30 * 1024
const FETCH_TIMEOUT_MS = 8000
const MAX_REDIRECTS = 5
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const NON_HTTP_SCHEME = /^(?:mailto|javascript|data|file|ftp|ftps|ws|wss|tel|about|blob):/i
const EXPLICIT_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i

export const OgSchema = z.object({
  title: z.string(),
  cover: z.string(),
  description: z.string(),
})

type OgInfo = z.infer<typeof OgSchema>

function toIpv4(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`
}

function parseIpv6(hostname: string): number[] | null {
  const halves = hostname.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null

  const groups = [...head, ...Array<string>(missing).fill('0'), ...tail].map((part) => Number.parseInt(part, 16))
  return groups.some((part) => !Number.isInteger(part) || part < 0 || part > 0xffff) ? null : groups
}

function isPrivateIp(hostname: string): boolean {
  if (hostname.includes(':')) {
    const groups = parseIpv6(hostname)
    if (!groups) return true

    if (groups.slice(0, 5).every((part) => part === 0)) {
      if (groups[5] === 0xffff) return isPrivateIp(toIpv4(groups[6], groups[7]))
      if (groups[5] === 0) {
        if (groups[6] === 0 && groups[7] <= 1) return true
        return isPrivateIp(toIpv4(groups[6], groups[7]))
      }
    }

    const firstGroup = groups[0]
    return (firstGroup & 0xfe00) === 0xfc00 || (firstGroup & 0xffc0) === 0xfe80 || (firstGroup & 0xff00) === 0xff00
  }

  const parts = hostname.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false
  const [a, b, c] = parts

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  )
}

function assertPublicUrl(url: URL) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new HTTPException(400, { message: '不支持的 URL 协议' })
  }

  const hostname = url.hostname
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
    .replace(/\.+$/, '')
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new HTTPException(400, { message: '不允许访问本地地址' })
  }
  if (isPrivateIp(hostname)) throw new HTTPException(400, { message: '不允许访问私有网络地址' })
}

function parseTargetUrl(rawUrl: string): URL {
  const value = rawUrl.trim()
  if (!value) throw new HTTPException(400, { message: '无效的 URL' })
  if (NON_HTTP_SCHEME.test(value)) throw new HTTPException(400, { message: '不支持的 URL 协议' })

  const link = EXPLICIT_SCHEME.test(value) ? value : value.startsWith('//') ? `https:${value}` : `https://${value}`

  try {
    const target = new URL(link)
    assertPublicUrl(target)
    target.hash = ''
    return target
  } catch (error) {
    if (error instanceof HTTPException) throw error
    throw new HTTPException(400, { message: '无效的 URL' })
  }
}

async function cancelBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel()
  } catch {
    // 忽略取消响应体时的异常
  }
}

async function fetchWithSafeRedirects(
  url: URL,
  deadline: number,
  redirects = 0,
  visited = new Set<string>(),
): Promise<Response> {
  if (redirects > MAX_REDIRECTS) throw new HTTPException(400, { message: '重定向次数过多' })
  assertPublicUrl(url)

  if (visited.has(url.href)) throw new HTTPException(400, { message: '重定向循环' })
  visited.add(url.href)

  const remaining = deadline - Date.now()
  if (remaining <= 0) throw new HTTPException(502, { message: '目标网页请求超时' })

  let response: Response
  try {
    response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(remaining),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    })
  } catch {
    throw new HTTPException(502, { message: '目标网页请求失败' })
  }

  if (REDIRECT_STATUSES.has(response.status)) {
    const location = response.headers.get('location')
    await cancelBody(response)
    if (!location) throw new HTTPException(400, { message: '重定向缺少 Location 头' })

    let next: URL
    try {
      next = new URL(location, url)
    } catch {
      throw new HTTPException(400, { message: '重定向地址无效' })
    }
    return fetchWithSafeRedirects(next, deadline, redirects + 1, visited)
  }

  if (!response.ok) {
    await cancelBody(response)
    throw new HTTPException(502, { message: `目标网页请求失败（${response.status}）` })
  }

  return response
}

function resolveEncoding(bytes: Uint8Array, contentType: string): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8'
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le'
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be'

  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1]
  const fromMeta = /<meta\b[^>]*charset\s*=\s*["']?\s*([\w-]+)/i.exec(
    new TextDecoder('latin1').decode(bytes.subarray(0, 4096)),
  )?.[1]
  const encoding = (fromHeader || fromMeta || 'utf-8').toLowerCase()
  return encoding === 'iso-8859-1' || encoding === 'latin1' ? 'windows-1252' : encoding
}

async function readHead(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return response.text()

  const chunks: Uint8Array[] = []
  let length = 0
  let done = false

  try {
    while (!done && length < MAX_HTML_BYTES) {
      const result = await reader.read()
      if (result.value?.length) {
        const remaining = MAX_HTML_BYTES - length
        const chunk = result.value.length > remaining ? result.value.subarray(0, remaining) : result.value
        chunks.push(chunk)
        length += chunk.length
        if (result.value.length > remaining) {
          done = true
          await reader.cancel().catch(() => {})
        }
      }
      if (result.done) done = true
    }
    if (!done) await reader.cancel().catch(() => {})
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }

  const encoding = resolveEncoding(bytes, response.headers.get('content-type') || '')
  try {
    return new TextDecoder(encoding).decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function resolveCover(rawImage: string, baseUrl: string): string {
  if (!rawImage) return ''
  try {
    const absolute = new URL(rawImage, baseUrl)
    return absolute.protocol === 'http:' || absolute.protocol === 'https:' ? absolute.href : ''
  } catch {
    return ''
  }
}

export function parseOgHtml(html: string, baseUrl: string): OgInfo {
  const $ = load(html)
  const meta = new Map<string, string>()

  $('meta').each((_, element) => {
    const node = $(element)
    const content = normalizeText(node.attr('content') ?? '')
    if (!content) return

    const key = (node.attr('property') || node.attr('name') || '').trim().toLowerCase()
    if (key && !meta.has(key)) meta.set(key, content)
  })

  const metaContent = (keys: string[]) => {
    for (const key of keys) {
      const value = meta.get(key)
      if (value) return value
    }
    return ''
  }

  const title = metaContent(['og:title', 'twitter:title', 'title']) || normalizeText($('title').first().text())
  const description = metaContent(['og:description', 'twitter:description', 'description'])

  let cover = ''
  for (const key of ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src']) {
    cover = resolveCover(meta.get(key) ?? '', baseUrl)
    if (cover) break
  }
  if (!cover) {
    cover = resolveCover(normalizeText($('link[rel="image_src" i]').attr('href') ?? ''), baseUrl)
  }

  return {
    title,
    cover,
    description,
  }
}

async function fetchOgInfo(target: URL): Promise<OgInfo> {
  const deadline = Date.now() + FETCH_TIMEOUT_MS
  const response = await fetchWithSafeRedirects(target, deadline)
  const mediaType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  const isHTML = mediaType === 'text/html' || mediaType === 'application/xhtml+xml'

  if (!isHTML) {
    await cancelBody(response)
    throw new HTTPException(400, { message: '目标 URL 不是一个 HTML 页面，无法解析 OG 信息' })
  }

  let html: string
  try {
    html = await readHead(response)
  } catch {
    await cancelBody(response)
    throw new HTTPException(502, { message: '目标网页读取失败' })
  }

  return parseOgHtml(html, response.url || target.href)
}

export async function getOgInfo(rawUrl: string, forceUpdate = false): Promise<OgInfo> {
  const target = parseTargetUrl(rawUrl)
  return withCache(`og:${target.href}`, OG_CACHE_TTL, () => fetchOgInfo(target), forceUpdate)
}
