import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'

const BAIKE_CACHE_TTL = 60 * 60 * 1000
const NAVIGATION_CONCURRENCY = 5

export const BaikeItemSchema = z
  .object({
    title: z.string(),
    description: z.string(),
    cover: z.string(),
    url: z.string(),
  })
  .openapi('BaikeItem')

export const BaikeSchema = z
  .object({
    title: z.string(),
    description: z.string(),
    content: z.string(),
    cover: z.string(),
    url: z.string(),
  })
  .openapi('Baike')

type BaikeInfo = z.infer<typeof BaikeSchema>
type BaikeItem = z.infer<typeof BaikeItemSchema>

interface NavigationLemma {
  lemmaId?: number
  lemmaTitle?: string
  lemmaDesc?: string
  redirectDesc?: string
  abstractPic?: string
  isCurrent?: number
}

async function fetchBaike(query: string): Promise<BaikeInfo> {
  const api = new URL('https://baike.baidu.com/api/openapi/BaikeLemmaCardApi')
  api.searchParams.set('appid', '379020')
  api.searchParams.set('bk_key', query)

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
    content: String(data.abstract ?? ''),
    cover: String(data.image ?? ''),
    url: String(data.totalUrl ?? data.url ?? ''),
  }
}

async function fetchNavigationPage(title: string, page: number) {
  const api = new URL('https://wapbaike.baidu.com/smartapp/appui/wiki/navigation')
  api.searchParams.set('lemmaTitle', title)
  api.searchParams.set('_A', 'baike_sapp')
  api.searchParams.set('_T', '5C2MdYuGMYbTGOO7')
  api.searchParams.set('_V', '2.62.1')
  if (page > 0) api.searchParams.set('page', String(page))

  const data = await fetchJson<any>(api.toString())
  if (data?.errNo !== 0) {
    throw new HTTPException(502, { message: '上游服务请求失败' })
  }

  const lemmas: NavigationLemma[] = Array.isArray(data?.data?.navigation) ? data.data.navigation : []
  return { lemmas, hasMore: Boolean(data?.data?.hasMore) }
}

async function fetchBaikeNavigation(title: string) {
  const first = await fetchNavigationPage(title, 0)
  if (!first.hasMore) return first.lemmas

  const pages: NavigationLemma[][] = [first.lemmas]
  let nextPage = 1
  let done = false

  const worker = async () => {
    while (!done) {
      const page = nextPage++
      const result = await fetchNavigationPage(title, page)
      pages[page] = result.lemmas
      if (!result.hasMore) done = true
    }
  }

  await Promise.all(Array.from({ length: NAVIGATION_CONCURRENCY }, worker))
  return pages.flat()
}

function toBaikeItem(lemma: NavigationLemma, fallbackTitle: string): BaikeItem {
  const title = String(lemma.lemmaTitle || fallbackTitle)
  const path = lemma.lemmaId ? `/${lemma.lemmaId}` : ''

  return {
    title,
    description: String(lemma.lemmaDesc || lemma.redirectDesc || ''),
    cover: String(lemma.abstractPic || ''),
    url: `https://baike.baidu.com/item/${encodeURIComponent(title)}${path}`,
  }
}

async function getBaikeItems(title: string) {
  return withCache(`baike:navigation:${title}`, BAIKE_CACHE_TTL, async () => {
    const lemmas = await fetchBaikeNavigation(title)
    return {
      items: lemmas.map((lemma) => toBaikeItem(lemma, title)),
      hasCurrent: lemmas.some((lemma) => lemma.isCurrent === 1),
    }
  })
}

export async function getBaike(query: string, all = false): Promise<BaikeInfo | BaikeItem[]> {
  const current = await withCache(`baike:${query}`, BAIKE_CACHE_TTL, () => fetchBaike(query))
  if (!all) return current

  const { items: cachedItems, hasCurrent } = await getBaikeItems(current.title)
  const items = [...cachedItems]
  if (!hasCurrent) {
    items.unshift({
      title: current.title,
      description: current.description,
      cover: current.cover,
      url: current.url,
    })
  }

  return items
}
