import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const CACHE_TTL = 30 * 60 * 1000

const GameSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    cover: z.string(),
    originalPrice: z.number(),
    originalPriceText: z.string(),
    description: z.string(),
    seller: z.string(),
    isFreeNow: z.boolean(),
    freeStart: z.string().describe('免费开始时间（ISO 8601）'),
    freeStartAt: z.number().int().describe('免费开始时间戳（毫秒）'),
    freeEnd: z.string().describe('免费结束时间（ISO 8601）'),
    freeEndAt: z.number().int().describe('免费结束时间戳（毫秒）'),
    url: z.string(),
  })
  .openapi('EpicFreeGame')

const route = createRoute({
  method: 'get',
  path: '/epic/free',
  summary: 'Epic Games 免费游戏',
  description: '获取 Epic Games 商店当前和即将免费的游戏列表。',
  request: { query: CacheQuerySchema },
  responses: {
    200: {
      description: 'Epic Games 免费游戏列表',
      content: {
        'application/json': {
          schema: z.object({ data: z.array(GameSchema), meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    502: {
      description: '上游服务请求失败',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
})

function getFreeOffer(game: any) {
  const groups = [...(game.promotions?.promotionalOffers ?? []), ...(game.promotions?.upcomingPromotionalOffers ?? [])]

  for (const group of groups) {
    const offer = group.promotionalOffers?.find((item: any) => item.discountSetting?.discountPercentage === 0)
    if (offer) return offer
  }

  return undefined
}

function formatTimestamp(ts: number): string {
  return ts ? dayjs(ts).tz(TZ_SHANGHAI).format() : ''
}

async function fetchEpicFreeGames() {
  const api =
    'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=zh-CN&country=CN&allowCountries=CN'
  const data = await fetchJson<any>(api)
  const elements: any[] = data?.data?.Catalog?.searchStore?.elements ?? []
  const now = Date.now()

  return elements
    .filter((game) => ['OTHERS', 'BASE_GAME'].includes(game.offerType) && getFreeOffer(game))
    .toSorted((a, b) => {
      const aStart = getFreeOffer(a)?.startDate ?? ''
      const bStart = getFreeOffer(b)?.startDate ?? ''
      return new Date(aStart).getTime() - new Date(bStart).getTime() || a.title.localeCompare(b.title)
    })
    .map((game) => {
      const offer = getFreeOffer(game)!
      const startAt = offer.startDate ? new Date(offer.startDate).getTime() : 0
      const endAt = offer.endDate ? new Date(offer.endDate).getTime() : 0
      const slug =
        game.productSlug ||
        game.catalogNs?.mappings?.[0]?.pageSlug ||
        game.offerMappings?.[0]?.pageSlug ||
        game.urlSlug ||
        ''
      const keyImages: any[] = game.keyImages ?? []
      const cover = keyImages.find((item) => item.type === 'OfferImageWide')?.url || keyImages[0]?.url || ''

      return {
        id: game.id ?? '',
        title: (game.title || '-').replace('Mystery Game', '神秘游戏'),
        cover,
        originalPrice: (game.price?.totalPrice?.originalPrice ?? 0) / 100,
        originalPriceText: game.price?.totalPrice?.fmtPrice?.originalPrice || '暂无价格',
        description: (game.description || '暂无描述').replace('Mystery Game', '神秘游戏'),
        seller: game.seller?.name || '未知发行商',
        isFreeNow: startAt > 0 && now >= startAt && (!endAt || now < endAt),
        freeStart: formatTimestamp(startAt),
        freeStartAt: startAt,
        freeEnd: formatTimestamp(endAt),
        freeEndAt: endAt,
        url: slug ? `https://store.epicgames.com/store/zh-CN/p/${slug}` : '',
      }
    })
}

export const epicRouter = new OpenAPIHono<V3Env>()

epicRouter.openapi(route, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const games = await withCache('epic:free', CACHE_TTL, fetchEpicFreeGames, forceUpdate)

  return respondJson(c, games, {
    text: (items) =>
      `Epic Games 免费游戏\n\n${items
        .map((game, index) => {
          const title = game.title.includes('《') ? game.title : `《${game.title}》`
          const freeDesc = game.isFreeNow
            ? `现在免费，截至 ${formatTimestamp(game.freeEndAt)}`
            : `于 ${formatTimestamp(game.freeStartAt)} 至 ${formatTimestamp(game.freeEndAt)} 免费`
          return `${index + 1}. ${title}，${freeDesc}\n\n${game.description}`
        })
        .join('\n\n')}`,
    markdown: (items) =>
      `# Epic Games 免费游戏\n\n${items
        .map((game, index) => {
          const title = game.title.includes('《') ? game.title : `《${game.title}》`
          const freeDesc = game.isFreeNow
            ? `**现在免费**，截至 ${formatTimestamp(game.freeEndAt)}`
            : `${formatTimestamp(game.freeStartAt)} 至 ${formatTimestamp(game.freeEndAt)} 免费`
          const cover = game.cover ? `![${game.title}](${game.cover})\n\n` : ''
          return `### ${index + 1}. [${title}](${game.url})\n\n${freeDesc}\n\n${game.description}\n\n${cover}**发行商**：${game.seller} | **原价**：${game.originalPriceText}\n\n---\n`
        })
        .join('\n')}`,
  })
})
