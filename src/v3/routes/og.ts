import { Buffer } from 'node:buffer'
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { load } from 'cheerio'

import type { V3Env } from '../env.ts'
import { USER_AGENT } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const MAX_HTML_BYTES = 30 * 1024
const FETCH_TIMEOUT_MS = 8000
const MAX_REDIRECTS = 5

const OgSchema = z.object({
  title: z.string(),
  image: z.string(),
  description: z.string(),
})

const route = createRoute({
  method: 'get',
  path: '/tool/og',
  summary: 'Open Graph 信息解析',
  description: '解析目标网页的标题、描述和预览图。',
  request: {
    query: z.object({
      url: z.string().trim().min(1).openapi({ description: '目标网页 URL' }),
    }),
  },
  responses: {
    200: {
      description: 'Open Graph 信息',
      content: {
        'application/json': {
          schema: z.object({ data: OgSchema, meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    400: {
      description: 'URL 无效或不支持',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    502: {
      description: '上游服务请求失败',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
})

function isPrivateIp(hostname: string): boolean {
  if (hostname.includes(':')) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(hostname)
    if (mapped) return isPrivateIp(mapped[1])
    const firstGroup = Number.parseInt(hostname.split(':')[0] || '0', 16)
    return hostname === '::1' || (firstGroup & 0xfe00) === 0xfc00 || (firstGroup & 0xffc0) === 0xfe80
  }

  const parts = hostname.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false
  const [a, b] = parts
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  )
}

function assertPublicUrl(url: URL) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new HTTPException(400, { message: '不支持的 URL 协议' })
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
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

async function fetchWithSafeRedirects(url: URL, redirects = 0): Promise<Response> {
  if (redirects > MAX_REDIRECTS) throw new HTTPException(400, { message: '重定向次数过多' })
  assertPublicUrl(url)

  let response: Response
  try {
    response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { 'User-Agent': USER_AGENT },
    })
  } catch {
    throw new HTTPException(502, { message: '目标网页请求失败' })
  }

  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get('location')
    if (!location) throw new HTTPException(400, { message: '重定向缺少 Location 头' })
    return fetchWithSafeRedirects(new URL(location, url), redirects + 1)
  }

  return response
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
      done = result.done
      if (result.value) {
        chunks.push(result.value)
        length += result.value.length
      }
    }
    if (!done) await reader.cancel()
  } finally {
    reader.releaseLock()
  }

  const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))
  const contentType = response.headers.get('content-type') || ''
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1]
  const fromMeta = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(bytes.subarray(0, 4096).toString('latin1'))?.[1]
  let encoding = (fromHeader || fromMeta || 'utf-8').toLowerCase()
  if (encoding === 'iso-8859-1' || encoding === 'latin1') encoding = 'windows-1252'

  try {
    return new TextDecoder(encoding).decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}

async function fetchOg(rawUrl: string) {
  const link = !/^https?:\/\//i.test(rawUrl) ? `https://${rawUrl}` : rawUrl
  let target: URL
  try {
    target = new URL(link)
  } catch {
    throw new HTTPException(400, { message: '无效的 URL' })
  }

  const response = await fetchWithSafeRedirects(target)
  const type = response.headers.get('content-type') || ''
  const isHTML = ['text/html', 'application/xhtml+xml'].some((entry) => type.includes(entry))
  if (!isHTML) throw new HTTPException(400, { message: '目标 URL 不是一个 HTML 页面，无法解析 OG 信息' })

  const html = await readHead(response)
  const $ = load(html)
  const metaContent = (keys: string[]) => {
    const selectors = keys.flatMap((key) => [`meta[property="${key}" i]`, `meta[name="${key}" i]`])
    for (const element of $(selectors.join(', ')).toArray()) {
      const content = $(element).attr('content')
      if (content) return content.trim()
    }
    return ''
  }

  const title = metaContent(['og:title']) || $('title').first().text().trim()
  const description = metaContent(['og:description', 'description'])
  const rawImage = metaContent(['og:image', 'og:image:url', 'twitter:image'])
  let image = ''
  if (rawImage) {
    try {
      const absolute = new URL(rawImage, response.url)
      if (absolute.protocol === 'http:' || absolute.protocol === 'https:') image = absolute.href
    } catch {
      // 忽略无效的图片 URL
    }
  }

  return { title, image, description }
}

export const ogRouter = new OpenAPIHono<V3Env>()

ogRouter.openapi(route, async (c) => {
  const { url } = c.req.valid('query')
  const data = await fetchOg(url)

  return respondJson(c, data, {
    text: (value) => `标题: ${value.title}\n描述: ${value.description}`,
    markdown: (value) =>
      `# Open Graph 信息\n\n## [${value.title || '无标题'}](${url})\n\n${value.description ? `> ${value.description}\n\n` : ''}${value.image ? `![预览图](${value.image})` : '*无预览图*'}`,
  })
})
