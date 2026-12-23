import crypto from 'node:crypto'
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import langData from '../data/fanyi-langs.json' with { type: 'json' }
import type { V3Env } from '../env.ts'
import { USER_AGENT } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

interface LangItem {
  code: string
  label: string
  alphabet: string
}

const langMap = new Map<string, LangItem>()
let langPromise: Promise<void> | null = null

const md5Hex = (value: string) => crypto.createHash('md5').update(value).digest('hex')
const md5Buffer = (value: string) => crypto.createHash('md5').update(value).digest()

function aesDecode(value: string) {
  const key = 'ydsecret://query/key/B*RGygVywfNBwpmBaZg*WT7SIOUP2T0C9WHMZN39j^DAdaZhAnxvGcCY6VYFwnHl'
  const iv = 'ydsecret://query/iv/C@lZe2YzHtZ2CYgaXKSVfsb7Y4QWHjITPPZ0nQp87fBeJ!Iv6v^6fvi2WN@bYpJ4'
  const decipher = crypto.createDecipheriv('aes-128-cbc', md5Buffer(key), md5Buffer(iv))
  return decipher.update(value, 'base64', 'utf-8') + decipher.final('utf-8')
}

function getCommonParams(secretKey: string) {
  const now = String(Date.now())
  return {
    sign: md5Hex(`client=fanyideskweb&mysticTime=${now}&product=webfanyi&key=${secretKey}`),
    client: 'fanyideskweb',
    product: 'webfanyi',
    appVersion: '1.0.0',
    vendor: 'web',
    pointParam: 'client,mysticTime,product',
    mysticTime: now,
    keyfrom: 'fanyi.web',
  }
}

async function initLangs() {
  if (langMap.size > 0) return
  if (!langPromise) {
    langPromise = (async () => {
      try {
        const response = await fetch('https://api-overmind.youdao.com/openapi/get/luna/dict/luna-front/prod/langType', {
          signal: AbortSignal.timeout(5000),
          headers: { 'User-Agent': USER_AGENT },
        })
        if (!response.ok) throw new Error(`langType ${response.status}`)
        const { data = {} }: any = await response.json()
        const langs = [
          ...(data?.value?.textTranslate?.common || []),
          ...(data?.value?.textTranslate?.specify || []),
        ] as LangItem[]
        for (const lang of langs) {
          if (lang?.code) langMap.set(lang.code, lang)
        }
      } catch {
        // 回退到内置语言列表
      }

      if (langMap.size === 0) {
        const fallback = [
          ...((langData as any).data?.value?.textTranslate?.common || []),
          ...((langData as any).data?.value?.textTranslate?.specify || []),
        ] as LangItem[]
        for (const lang of fallback) {
          if (lang?.code) langMap.set(lang.code, lang)
        }
      }
    })()
  }
  await langPromise
}

async function getSecretKey() {
  const query = new URLSearchParams({
    keyid: 'webfanyi-key-getter',
    ...getCommonParams('asdjnjfenknafdfsdfsd'),
  }).toString()
  const response = await fetch(`https://dict.youdao.com/webtranslate/key?${query}`, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new HTTPException(502, { message: `翻译服务密钥获取失败: ${response.status}` })
  const data: any = await response.json()
  return data?.data?.secretKey || ''
}

async function fetchTranslate(text: string, from: string, to: string) {
  const secretKey = await getSecretKey()
  if (!secretKey) throw new HTTPException(502, { message: '翻译服务密钥获取失败' })

  const body = new URLSearchParams({
    from,
    to,
    i: text,
    dictResult: 'true',
    keyid: 'webfanyi',
    ...getCommonParams(secretKey),
  }).toString()

  let response: Response
  try {
    response = await fetch('https://dict.youdao.com/webtranslate', {
      method: 'POST',
      headers: {
        cookie: 'OUTFOX_SEARCH_USER_ID_NCOO=2100336809.6038957; OUTFOX_SEARCH_USER_ID=711138426@112.20.94.181',
        referer: 'https://fanyi.youdao.com/',
        'content-type': 'application/x-www-form-urlencoded',
        'User-Agent': USER_AGENT,
      },
      body,
      signal: AbortSignal.timeout(10000),
    })
  } catch (error: any) {
    throw new HTTPException(502, { message: `翻译服务请求失败: ${error?.message || '网络错误'}` })
  }

  if (!response.ok) throw new HTTPException(502, { message: `翻译服务请求失败: ${response.status}` })

  let data: any
  try {
    data = JSON.parse(aesDecode(await response.text()))
  } catch {
    throw new HTTPException(502, { message: '翻译服务响应解析失败' })
  }

  if (data?.code !== 0) {
    throw new HTTPException(502, { message: `翻译服务异常: ${JSON.stringify(data)}` })
  }
  return data
}

const TranslateSchema = z.object({
  source: z.object({
    text: z.string(),
    type: z.string(),
    typeDesc: z.string(),
    pronounce: z.string(),
  }),
  target: z.object({
    text: z.string(),
    type: z.string(),
    typeDesc: z.string(),
    pronounce: z.string(),
  }),
})

const LangSchema = z.object({
  code: z.string(),
  label: z.string(),
  alphabet: z.string(),
})

const translateRoute = createRoute({
  method: 'get',
  path: '/tool/fanyi',
  summary: '文本翻译',
  description: '使用有道翻译接口翻译文本。',
  request: {
    query: z.object({
      text: z.string().trim().min(1).openapi({ description: '待翻译文本' }),
      from: z.string().trim().optional().default('auto').openapi({ description: '源语言代码，默认 auto' }),
      to: z.string().trim().optional().default('auto').openapi({ description: '目标语言代码，默认 auto' }),
    }),
  },
  responses: {
    200: {
      description: '翻译结果',
      content: {
        'application/json': {
          schema: z.object({ data: TranslateSchema, meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    400: {
      description: '不支持的语言类型',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    502: {
      description: '翻译服务请求失败',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
})

const langsRoute = createRoute({
  method: 'get',
  path: '/tool/fanyi/langs',
  summary: '翻译支持语言列表',
  description: '获取翻译服务支持的语言列表。',
  responses: {
    200: {
      description: '语言列表',
      content: {
        'application/json': {
          schema: z.object({ data: z.array(LangSchema), meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
  },
})

export const fanyiRouter = new OpenAPIHono<V3Env>()

fanyiRouter.openapi(langsRoute, async (c) => {
  await initLangs()
  const langs = [...langMap.values()].toSorted((a, b) => (a.alphabet || '').localeCompare(b.alphabet || ''))
  return respondJson(c, langs, {
    text: (items) => items.map((item) => `${item.code}\t${item.label}\t${item.alphabet}`).join('\n'),
    markdown: (items) =>
      `# 翻译支持语言\n\n| 代码 | 语言 | 字母表 |\n|------|------|--------|\n${items
        .map((item) => `| ${item.code} | ${item.label} | ${item.alphabet} |`)
        .join('\n')}`,
  })
})

fanyiRouter.openapi(translateRoute, async (c) => {
  const { text, from, to } = c.req.valid('query')
  await initLangs()

  const isLangValid = (code: string) => code === 'auto' || langMap.has(code)
  if (!isLangValid(from) || !isLangValid(to)) {
    throw new HTTPException(400, { message: '不支持的语言类型，请通过 /tool/fanyi/langs 接口查询支持的语言类型' })
  }

  const data = await fetchTranslate(text, from, to)
  const responseItems: any[] = data?.translateResult?.flat() || []
  const [sourceType, targetType] = String(data?.type || '').split('2')

  const result = {
    source: {
      text: responseItems.map((e) => e.src).join('') || '',
      type: sourceType || '',
      typeDesc: langMap.get(sourceType)?.label || '',
      pronounce: responseItems.map((e) => e.srcPronounce).join('') || '',
    },
    target: {
      text: responseItems.map((e) => e.tgt).join('') || '',
      type: targetType || '',
      typeDesc: langMap.get(targetType)?.label || '',
      pronounce: responseItems.map((e) => e.tgtPronounce).join('') || '',
    },
  }

  return respondJson(c, result, {
    text: (value) => value.target.text,
    markdown: (value) => {
      const sourceLang = value.source.typeDesc || value.source.type
      const targetLang = value.target.typeDesc || value.target.type
      return `# 翻译结果\n\n## 原文 (${sourceLang})\n\n> ${value.source.text}\n\n${value.source.pronounce ? `*发音: ${value.source.pronounce}*\n\n` : ''}## 译文 (${targetLang})\n\n> ${value.target.text}\n\n${value.target.pronounce ? `*发音: ${value.target.pronounce}*` : ''}`
    },
  })
})
