import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 30 * 60 * 1000

export const GameSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    cover: z.string(),
    originalPrice: z.number(),
    originalPriceText: z.string(),
    description: z.string(),
    seller: z.string(),
    isFreeNow: z.boolean(),
    url: z.string(),
    freeStart: z.string().describe('免费开始时间（YYYY-MM-DD HH:mm:ss，上海时间）'),
    freeStartAt: z.number().int().describe('免费开始时间戳（毫秒）'),
    freeEnd: z.string().describe('免费结束时间（YYYY-MM-DD HH:mm:ss，上海时间）'),
    freeEndAt: z.number().int().describe('免费结束时间戳（毫秒）'),
  })
  .openapi('EpicFreeGame')

function getFreeOffer(game: any) {
  const groups = [...(game.promotions?.promotionalOffers ?? []), ...(game.promotions?.upcomingPromotionalOffers ?? [])]

  for (const group of groups) {
    const offer = group.promotionalOffers?.find((item: any) => item.discountSetting?.discountPercentage === 0)
    if (offer) return offer
  }

  return undefined
}

function formatTimestamp(ts: number): string {
  return ts ? dayjs(ts).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : ''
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
        url: slug ? `https://store.epicgames.com/store/zh-CN/p/${slug}` : '',
        freeStart: formatTimestamp(startAt),
        freeStartAt: startAt,
        freeEnd: formatTimestamp(endAt),
        freeEndAt: endAt,
      }
    })
}

export function getEpicFreeGames(forceUpdate = false) {
  return withCache('epic:free', CACHE_TTL, fetchEpicFreeGames, forceUpdate)
}
