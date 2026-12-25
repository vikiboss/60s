import crypto from 'node:crypto'

import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { initLangs, langMap } from '../lib/fanyi.ts'
import { USER_AGENT } from '../lib/fetch.ts'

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

export const TranslateSchema = z.object({
  source: z.object({
    text: z.string(),
    type: z.string(),
    typeText: z.string(),
    pronounce: z.string(),
  }),
  target: z.object({
    text: z.string(),
    type: z.string(),
    typeText: z.string(),
    pronounce: z.string(),
  }),
})

export async function getTranslate(text: string, from: string, to: string) {
  await initLangs()

  const isLangValid = (code: string) => code === 'auto' || langMap.has(code)
  if (!isLangValid(from) || !isLangValid(to)) {
    throw new HTTPException(400, { message: '不支持的语言类型，请通过 /v3/static/fanyi-langs 接口查询支持的语言类型' })
  }

  const data = await fetchTranslate(text, from, to)
  const responseItems: any[] = data?.translateResult?.flat() || []
  const [sourceType, targetType] = String(data?.type || '').split('2')

  return {
    source: {
      text: responseItems.map((e) => e.src).join('') || '',
      type: sourceType || '',
      typeText: langMap.get(sourceType)?.label || '',
      pronounce: responseItems.map((e) => e.srcPronounce).join('') || '',
    },
    target: {
      text: responseItems.map((e) => e.tgt).join('') || '',
      type: targetType || '',
      typeText: langMap.get(targetType)?.label || '',
      pronounce: responseItems.map((e) => e.tgtPronounce).join('') || '',
    },
  }
}
