import crypto from 'node:crypto'
import { Buffer } from 'node:buffer'
import { brotliCompressSync, brotliDecompressSync, deflateSync, gzipSync, inflateSync, unzipSync } from 'node:zlib'

import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import qrcode, { type Params } from 'yaqrcode'

import type { V3Env } from '../env.ts'
import { fetchJson, fetchText } from '../lib/fetch.ts'
import { negotiateResponse } from '../lib/negotiate.ts'
import { respondJson } from '../lib/respond.ts'
import { withMeta } from '../lib/response.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const successResponse = (dataSchema: z.ZodType, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: z.object({ data: dataSchema, meta: MetaSchema }),
    },
    'text/plain': { schema: z.string() },
    'text/markdown': { schema: z.string() },
  },
})

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
})

const TransformPairSchema = z.object({
  encoded: z.string(),
  decoded: z.string(),
})

const HashSchema = z.object({
  source: z.string(),
  md5: z.string(),
  sha: z.object({
    sha1: z.string(),
    sha256: z.string(),
    sha512: z.string(),
  }),
  base64: TransformPairSchema,
  url: TransformPairSchema,
  gzip: TransformPairSchema,
  deflate: TransformPairSchema,
  brotli: TransformPairSchema,
})

const hashContent = (content: string) => {
  const hash = (algorithm: string) => crypto.createHash(algorithm).update(content).digest('hex')
  const binary = Buffer.from(content)

  return {
    source: content,
    md5: hash('md5'),
    sha: {
      sha1: hash('sha1'),
      sha256: hash('sha256'),
      sha512: hash('sha512'),
    },
    base64: {
      encoded: binary.toString('base64'),
      decoded: Buffer.from(content, 'base64').toString('utf8'),
    },
    url: {
      encoded: encodeURIComponent(content),
      decoded: (() => {
        try {
          return decodeURIComponent(content)
        } catch {
          return ''
        }
      })(),
    },
    gzip: {
      encoded: gzipSync(binary).toString('hex'),
      decoded: (() => {
        try {
          return unzipSync(Buffer.from(content.replace(/\s*/g, ''), 'hex')).toString('utf8')
        } catch {
          return ''
        }
      })(),
    },
    deflate: {
      encoded: deflateSync(binary).toString('hex'),
      decoded: (() => {
        try {
          return inflateSync(Buffer.from(content.replace(/\s*/g, ''), 'hex')).toString('utf8')
        } catch {
          return ''
        }
      })(),
    },
    brotli: {
      encoded: brotliCompressSync(binary).toString('hex'),
      decoded: (() => {
        try {
          return brotliDecompressSync(Buffer.from(content.replace(/\s*/g, ''), 'hex')).toString('utf8')
        } catch {
          return ''
        }
      })(),
    },
  }
}

const hashViews = {
  text: (value: z.infer<typeof HashSchema>) =>
    `Hash 等编码转换结果\n\nsource => ${value.source}\nmd5 => ${value.md5}\nsha1 => ${value.sha.sha1}\nsha256 => ${value.sha.sha256}\nsha512 => ${value.sha.sha512}\nbase64.encoded => ${value.base64.encoded}\nbase64.decoded => ${value.base64.decoded}\nurl.encoded => ${value.url.encoded}\nurl.decoded => ${value.url.decoded}`,
  markdown: (value: z.infer<typeof HashSchema>) =>
    `# Hash & 编码转换\n\n## 原始内容\n\n\`\`\`\n${value.source}\n\`\`\`\n\n## Hash 值\n\n**MD5**: \`${value.md5}\`\n\n**SHA1**: \`${value.sha.sha1}\`\n\n**SHA256**: \`${value.sha.sha256}\`\n\n**SHA512**: \`${value.sha.sha512}\`\n\n## 编码结果\n\n### Base64\n- **编码**: \`${value.base64.encoded}\`\n- **解码**: \`${value.base64.decoded}\`\n\n### URL\n- **编码**: \`${value.url.encoded}\`\n- **解码**: \`${value.url.decoded}\``,
}

const hashGetRoute = createRoute({
  method: 'get',
  path: '/tool/hash',
  summary: 'Hash 与编码转换',
  description: '计算字符串的 MD5、SHA、Base64、URL 编码及压缩结果。',
  request: {
    query: z.object({
      content: z.string().min(1).openapi({ description: '待处理内容' }),
    }),
  },
  responses: {
    200: successResponse(HashSchema, 'Hash 与编码转换结果'),
    400: errorResponse('参数校验失败'),
  },
})

const hashPostRoute = createRoute({
  method: 'post',
  path: '/tool/hash',
  summary: 'Hash 与编码转换（POST）',
  description: '通过请求体提交字符串并计算 Hash 与编码结果。',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            content: z.string().min(1).openapi({ description: '待处理内容' }),
          }),
        },
      },
    },
  },
  responses: {
    200: successResponse(HashSchema, 'Hash 与编码转换结果'),
    400: errorResponse('参数校验失败'),
  },
})

const QrQuerySchema = z.object({
  text: z.string().min(1).openapi({ description: '二维码内容' }),
  size: z.coerce
    .number()
    .int()
    .min(32)
    .max(1024)
    .default(256)
    .openapi({ description: '尺寸（像素），32-1024，默认 256' }),
  level: z
    .string()
    .regex(/^[LMQHlmqh]$/, '纠错级别需为 L/M/Q/H')
    .default('M')
    .openapi({ description: '纠错级别：L/M/Q/H，默认 M' }),
  type: z.coerce.number().int().min(1).max(40).optional().openapi({ description: '二维码版本号（1-40），可选' }),
})

const QrDataSchema = z.object({
  mimeType: z.string(),
  text: z.string(),
  size: z.number().int(),
  level: z.enum(['L', 'M', 'Q', 'H']),
  typeNumber: z.number().int().nullable(),
  base64: z.string(),
  dataUri: z.string(),
})

const qrRoute = createRoute({
  method: 'get',
  path: '/tool/qrcode',
  summary: '二维码生成',
  description: '将文本生成二维码。通过 Accept 请求头选择 JSON、纯文本、Markdown 或 GIF 图片。',
  request: { query: QrQuerySchema },
  responses: {
    200: {
      description: '二维码生成结果',
      content: {
        'application/json': {
          schema: z.object({ data: QrDataSchema, meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
        'image/gif': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
    400: errorResponse('参数校验失败'),
    406: errorResponse('不支持的响应类型'),
  },
})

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

const ipRoute = createRoute({
  method: 'get',
  path: '/tool/ip',
  summary: 'IP 查询',
  description: '查询指定 IP 或当前请求来源 IP 的地理与网络信息。',
  request: {
    query: z.object({
      ip: z.string().trim().optional().openapi({ description: '要查询的 IP 地址，不传则自动识别客户端 IP' }),
    }),
  },
  responses: {
    200: successResponse(IpInfoSchema, 'IP 信息'),
    502: errorResponse('上游服务请求失败'),
  },
})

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

export const toolsRouter = new OpenAPIHono<V3Env>()

toolsRouter.openapi(hashGetRoute, async (c) => {
  const { content } = c.req.valid('query')
  return respondJson(c, hashContent(content), hashViews)
})

toolsRouter.openapi(hashPostRoute, async (c) => {
  const { content } = c.req.valid('json')
  return respondJson(c, hashContent(content), hashViews)
})

toolsRouter.openapi(qrRoute, async (c) => {
  const { text, size, level, type } = c.req.valid('query')
  const normalizedLevel = level.toUpperCase() as 'L' | 'M' | 'Q' | 'H'
  const dataUri = qrcode(text, {
    size,
    errorCorrectLevel: normalizedLevel,
    typeNumber: type as Params['typeNumber'] | undefined,
  })
  const base64 = dataUri.split(',')[1] || ''
  const mimeType = dataUri.match(/^data:([^;]+)/)?.[1] ?? 'image/gif'
  const data = {
    mimeType,
    text,
    size,
    level: normalizedLevel,
    typeNumber: type ?? null,
    base64,
    dataUri,
  }

  return negotiateResponse(c, data, [
    {
      mediaType: 'application/json',
      render: (value, ctx) => JSON.stringify(withMeta(ctx, value), null, 2),
    },
    { mediaType: 'text/plain', render: (value) => value.base64 },
    {
      mediaType: 'text/markdown',
      render: (value) =>
        `# 二维码生成\n\n**内容**: ${value.text}\n\n**尺寸**: ${value.size}px\n\n**纠错级别**: ${value.level}\n\n![QR Code](${value.dataUri})`,
    },
    {
      mediaType: 'image/gif',
      render: (value) => new Uint8Array(Buffer.from(value.base64, 'base64')),
    },
  ])
})

toolsRouter.openapi(ipRoute, async (c) => {
  const { ip: inputIp } = c.req.valid('query')
  let ip = inputIp || getClientIP(c.req.raw.headers)

  if (!inputIp && (!ip || isLocalIP(ip))) {
    const publicIP = await getPublicIP()
    if (publicIP) ip = publicIP
  }

  const data = await fetchIpInfo(ip)

  return respondJson(c, data, {
    text: (value) => value.ip,
    markdown: (value) =>
      `# IP 地址查询\n\n## ${value.ip}\n\n${value.continentCode ? `**洲代码**: ${value.continentCode}\n\n` : ''}${value.country ? `**国家**: ${value.country}\n\n` : ''}${value.region ? `**地区**: ${value.region}\n\n` : ''}${value.city ? `**城市**: ${value.city}\n\n` : ''}${value.isp ? `**运营商**: ${value.isp}` : ''}`,
  })
})
