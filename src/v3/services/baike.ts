import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'

export const BaikeSchema = z.object({
  title: z.string(),
  description: z.string(),
  abstract: z.string(),
  cover: z.string(),
  hasOther: z.boolean(),
  url: z.string(),
})

async function fetchBaike(word: string) {
  const api = new URL('https://baike.baidu.com/api/openapi/BaikeLemmaCardApi')
  api.searchParams.set('appid', '379020')
  api.searchParams.set('bk_key', word)

  let data: any
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      data = await fetchJson<any>(api.toString())
      if (data?.title) break
    } catch {
      // 重试
    }
  }

  if (!data?.title) {
    throw new HTTPException(404, { message: '未找到相关词条' })
  }

  return {
    title: String(data.title ?? ''),
    description: String(data.desc ?? ''),
    abstract: String(data.abstract ?? ''),
    cover: String(data.image ?? ''),
    hasOther: Boolean(data.hasOther),
    url: String(data.url ?? ''),
  }
}

export function getBaike(word: string) {
  return withCache(`baike:${word}`, 60 * 60 * 1000, () => fetchBaike(word))
}
