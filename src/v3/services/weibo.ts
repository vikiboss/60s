import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'

const WEIBO_COOKIE =
  'WEIBOCN_FROM=1110006030; SUB=_2AkMe1h3tf8NxqwFRmvsXxG7ia4h2wwrEieKoiuw2JRM3HRl-yT9kqnc9tRB6NVYzAmxCM1izZSWe9-xcPQmmL_NGEnIl; SUBP=0033WrSXqPxfM72-Ws9jqgMF55529P9D9WhR9EPgz3BDPWy-YHwFuiIb; MLOGIN=0; _T_WM=38152265571; XSRF-TOKEN=86baeb; M_WEIBOCN_PARAMS=luicode%3D10000011%26lfid%3D102803%26launchid%3D10000360-page_H5%26fid%3D106003type%253D25%2526t%253D3%2526disable_hot%253D1%2526filter_type%253Drealtimehot%26uicode%3D10000011'

export const WeiboItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  hotValue: z.number(),
  url: z.string(),
})

async function fetchWeibo() {
  const api =
    'https://m.weibo.cn/api/container/getIndex?containerid=106003type%3D25%26t%3D3%26disable_hot%3D1%26filter_type%3Drealtimehot'
  const body = await fetchJson<any>(api, { headers: { Cookie: WEIBO_COOKIE } })
  const list: any[] = body?.data?.cards?.[0]?.card_group ?? []
  const hotRegex = /(\d+)/

  return list
    .filter((item) => /img_search_\d+/.test(item.pic ?? ''))
    .map((item, index) => ({
      rank: index + 1,
      title: item.desc ?? '',
      hotValue: Number.parseInt(String(item.desc_extr ?? '').match(hotRegex)?.[1] ?? '0', 10),
      url: `https://s.weibo.com/weibo?q=${encodeURIComponent(item.desc ?? '')}`,
    }))
}

export function getWeiboHot(forceUpdate = false) {
  return withCache('hot:weibo', HOT_CACHE_TTL, fetchWeibo, forceUpdate)
}
