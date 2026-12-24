import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { pickByIndex } from '../lib/pick.ts'

export const KfcSchema = z.object({
  index: z.number().int(),
  kfc: z.string(),
})

async function fetchKfcList() {
  const urls = [
    'https://cdn.jsdmirror.com/gh/vikiboss/v50/static/v50.json',
    'https://raw.githubusercontent.com/vikiboss/v50/refs/heads/main/static/v50.json',
    'https://cdn.jsdelivr.net/gh/vikiboss/v50/static/v50.json',
    'https://v50.deno.dev/list',
  ]

  for (const url of urls) {
    try {
      const list = JSON.parse(await fetchText(url, {}, 3000))
      if (Array.isArray(list) && list.length) return list as string[]
    } catch {
      // 尝试下一个地址
    }
  }

  throw new HTTPException(502, { message: '获取疯狂星期四文案失败' })
}

export async function getKfc(index?: number) {
  const list = await withCache('fun:kfc', 24 * 60 * 60 * 1000, fetchKfcList)
  const picked = pickByIndex(list, index, '疯狂星期四文案')
  return { index: picked.index, kfc: picked.item }
}
