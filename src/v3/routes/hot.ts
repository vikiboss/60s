import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { load } from 'cheerio'

import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchText } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const CACHE_TTL = 10 * 60 * 1000
const WEIBO_COOKIE =
  'WEIBOCN_FROM=1110006030; SUB=_2AkMe1h3tf8NxqwFRmvsXxG7ia4h2wwrEieKoiuw2JRM3HRl-yT9kqnc9tRB6NVYzAmxCM1izZSWe9-xcPQmmL_NGEnIl; SUBP=0033WrSXqPxfM72-Ws9jqgMF55529P9D9WhR9EPgz3BDPWy-YHwFuiIb; MLOGIN=0; _T_WM=38152265571; XSRF-TOKEN=86baeb; M_WEIBOCN_PARAMS=luicode%3D10000011%26lfid%3D102803%26launchid%3D10000360-page_H5%26fid%3D106003type%253D25%2526t%253D3%2526disable_hot%253D1%2526filter_type%253Drealtimehot%26uicode%3D10000011'

const WeiboItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  hotValue: z.number(),
  url: z.string(),
})

const ZhihuItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  description: z.string(),
  cover: z.string(),
  heatText: z.string(),
  answerCount: z.number().int(),
  followerCount: z.number().int(),
  commentCount: z.number().int(),
  createdAt: z.string(),
  url: z.string(),
})

const BiliItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  url: z.string(),
})

const DouyinItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  hotValue: z.number(),
  cover: z.string(),
  url: z.string(),
  eventTime: z.string(),
  eventTimeAt: z.number().int(),
  activeTime: z.string(),
  activeTimeAt: z.number().int(),
})

const ToutiaoItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  hotValue: z.number(),
  cover: z.string(),
  url: z.string(),
})

const BaiduHotItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  description: z.string(),
  score: z.number(),
  scoreText: z.string(),
  cover: z.string().nullable(),
  tag: z.string().nullable(),
  tagText: z.string().nullable(),
  url: z.string(),
})

const TiebaItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  description: z.string(),
  abstract: z.string(),
  score: z.number(),
  scoreText: z.string(),
  avatar: z.string().nullable(),
  url: z.string(),
})

const successResponse = (itemSchema: z.ZodType, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: z.object({ data: z.array(itemSchema), meta: MetaSchema }),
    },
    'text/plain': { schema: z.string() },
    'text/markdown': { schema: z.string() },
  },
})

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
})

function createRouteConfig(
  path: string,
  summary: string,
  description: string,
  itemSchema: z.ZodType,
  itemDescription: string,
) {
  return createRoute({
    method: 'get',
    path,
    summary,
    description,
    request: { query: CacheQuerySchema },
    responses: {
      200: successResponse(itemSchema, itemDescription),
      502: errorResponse('上游服务请求失败'),
    },
  })
}

function hotViews<T extends { title: string; url: string }>(title: string, note?: (item: T) => string) {
  return {
    text: (items: T[]) =>
      `${title}\n\n${items.map((item, index) => `${index + 1}. ${item.title}${note ? ` (${note(item)})` : ''}`).join('\n')}`,
    markdown: (items: T[]) =>
      `# ${title}\n\n${items
        .map((item, index) => `${index + 1}. [${item.title}](${item.url})${note ? ` — ${note(item)}` : ''}`)
        .join('\n')}`,
  }
}

function formatTimestamp(ts: number): string {
  return ts ? dayjs(ts).tz(TZ_SHANGHAI).format() : ''
}

function formatScore(score: number): string {
  return score >= 10000 ? `${Math.round(score / 100) / 100}w` : String(score)
}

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

async function fetchZhihu() {
  const body = await fetchJson<any>('https://api.zhihu.com/topstory/hot-lists/total?limit=30')
  const list: any[] = body?.data ?? []

  return list.map((item, index) => {
    const target = item.target ?? {}
    const created = target.created ? target.created * 1000 : 0

    return {
      rank: index + 1,
      title: target.title ?? '',
      description: target.excerpt ?? '',
      cover: item.children?.[0]?.thumbnail ?? '',
      heatText: item.detail_text ?? '',
      answerCount: target.answer_count ?? 0,
      followerCount: target.follower_count ?? 0,
      commentCount: target.comment_count ?? 0,
      createdAt: formatTimestamp(created),
      url: String(target.url ?? '')
        .replace('api.', 'www.')
        .replace('questions', 'question'),
    }
  })
}

async function fetchBilibili() {
  try {
    const body = await fetchJson<any>('https://api.bilibili.com/x/web-interface/wbi/search/square?limit=50')
    const list: any[] = body?.data?.trending?.list ?? []
    if (list.length) {
      return list.map((item, index) => ({
        rank: index + 1,
        title: item.keyword || item.show_name || '',
        url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(item.keyword || item.show_name || '')}`,
      }))
    }
  } catch {
    // 尝试备用接口
  }

  const body = await fetchJson<any>('https://app.bilibili.com/x/v2/search/trending/ranking?limit=50')
  const list: any[] = (body?.data?.list ?? []).filter((item: any) => Number(item?.is_commercial) === 0)

  return list.map((item, index) => ({
    rank: index + 1,
    title: item.keyword || item.show_name || '',
    url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(item.keyword || item.show_name || '')}`,
  }))
}

async function fetchDouyin() {
  const body = await fetchJson<any>('https://aweme-lq.snssdk.com/aweme/v1/hot/search/list/?aid=1128&version_code=880')
  const data = body?.data ?? {}
  const list: any[] = data.word_list ?? []
  const activeTime =
    data.active_time && dayjs(data.active_time).isValid() ? dayjs(data.active_time).tz(TZ_SHANGHAI).format() : ''
  const activeTimeAt = activeTime ? dayjs(activeTime).valueOf() : 0

  return list.map((item, index) => {
    const eventTimeAt = item.event_time ? item.event_time * 1000 : 0

    return {
      rank: index + 1,
      title: item.word ?? '',
      hotValue: item.hot_value ?? 0,
      cover: item.word_cover?.url_list?.[0] ?? '',
      url: item.word ? `https://www.douyin.com/search/${encodeURIComponent(item.word)}` : '',
      eventTime: formatTimestamp(eventTimeAt),
      eventTimeAt,
      activeTime,
      activeTimeAt,
    }
  })
}

async function fetchToutiao() {
  const body = await fetchJson<any>('https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc')
  const list: any[] = body?.data ?? []

  return list.map((item, index) => ({
    rank: index + 1,
    title: item.Title ?? '',
    hotValue: Number(item.HotValue ?? 0),
    cover: item.Image?.url ?? '',
    url: String(item.Url ?? '')
      .split('?')[0]
      .replace(/\/$/, ''),
  }))
}

async function fetchBaiduHot() {
  const html = await fetchText('https://top.baidu.com/board?tab=realtime')
  const raw = html.match(/<!--s-data:(.*?)-->/s)?.[1] ?? '{}'
  const data: any[] = JSON.parse(raw.replace(/\\-/g, '-'))?.data?.cards?.[0]?.content ?? []
  const hotTagMap: Record<string, string | null> = { '0': null, '1': '新', '3': '热' }

  return data
    .filter((item) => !item.isTop)
    .map((item, index) => {
      const score = Number.parseInt(item.hotScore ?? '0', 10) || 0

      return {
        rank: index + 1,
        title: item.word ?? '',
        description: item.desc ?? '',
        score,
        scoreText: formatScore(score),
        cover: item.img || null,
        tag: item.hotTag ?? null,
        tagText: hotTagMap[item.hotTag] ?? null,
        url: String(item.url ?? '').startsWith('http') ? item.url : `https://www.baidu.com${item.url ?? ''}`,
      }
    })
}

async function fetchTieba() {
  const body = await fetchJson<any>('https://tieba.baidu.com/hottopic/browse/topicList')
  const list: any[] = body?.data?.bang_topic?.topic_list ?? []

  return list.map((item, index) => {
    const score = Number(item.discuss_num ?? 0) || 0

    return {
      rank: index + 1,
      title: item.topic_name ?? '',
      description: item.topic_desc ?? '',
      abstract: item.abstract ?? '',
      score,
      scoreText: formatScore(score),
      avatar: item.topic_avatar || item.topic_default_avatar || null,
      url: item.topic_url ?? '',
    }
  })
}

const weiboRoute = createRouteConfig('/hot/weibo', '微博热搜', '获取微博实时热搜榜。', WeiboItemSchema, '微博热搜列表')
const zhihuRoute = createRouteConfig('/hot/zhihu', '知乎热榜', '获取知乎实时热榜。', ZhihuItemSchema, '知乎热榜列表')
const biliRoute = createRouteConfig('/hot/bilibili', 'B站热搜', '获取 B 站实时热搜。', BiliItemSchema, 'B站热搜列表')
const douyinRoute = createRouteConfig('/hot/douyin', '抖音热搜', '获取抖音实时热搜。', DouyinItemSchema, '抖音热搜列表')
const toutiaoRoute = createRouteConfig(
  '/hot/toutiao',
  '头条热搜',
  '获取今日头条实时热搜。',
  ToutiaoItemSchema,
  '头条热搜列表',
)
const baiduHotRoute = createRouteConfig(
  '/hot/baidu',
  '百度热搜',
  '获取百度实时热搜。',
  BaiduHotItemSchema,
  '百度热搜列表',
)
const tiebaRoute = createRouteConfig(
  '/hot/tieba',
  '贴吧热议',
  '获取百度贴吧热门话题。',
  TiebaItemSchema,
  '贴吧热议列表',
)

export const hotRouter = new OpenAPIHono<V3Env>()

hotRouter.openapi(weiboRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:weibo', CACHE_TTL, fetchWeibo, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('微博实时热搜', (item) => String(item.hotValue)),
  )
})

hotRouter.openapi(zhihuRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:zhihu', CACHE_TTL, fetchZhihu, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('知乎实时热榜', (item) => item.heatText),
  )
})

hotRouter.openapi(biliRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:bilibili', CACHE_TTL, fetchBilibili, forceUpdate)
  return respondJson(c, items, hotViews('B站实时热搜'))
})

hotRouter.openapi(douyinRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:douyin', CACHE_TTL, fetchDouyin, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('抖音实时热搜', (item) => String(item.hotValue)),
  )
})

hotRouter.openapi(toutiaoRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:toutiao', CACHE_TTL, fetchToutiao, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('头条实时热搜', (item) => String(item.hotValue)),
  )
})

hotRouter.openapi(baiduHotRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:baidu', CACHE_TTL, fetchBaiduHot, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('百度实时热搜', (item) => item.scoreText),
  )
})

hotRouter.openapi(tiebaRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:tieba', CACHE_TTL, fetchTieba, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('百度贴吧热门话题', (item) => item.scoreText),
  )
})

const RednoteItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  score: z.string(),
  wordType: z.string(),
  icon: z.string(),
  url: z.string(),
})

const DongchediItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  url: z.string(),
  score: z.number(),
  scoreText: z.string(),
})

const QuarkItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  content: z.string(),
  source: z.string(),
  cover: z.string(),
  images: z.array(
    z.object({
      url: z.string(),
      width: z.number(),
      height: z.number(),
      type: z.string(),
      description: z.string().optional(),
    }),
  ),
  category: z.array(z.string()),
  tags: z.array(z.string()),
  likeCount: z.number().int(),
  shareCount: z.number().int(),
  commentCount: z.number().int(),
  published: z.string(),
  publishedAt: z.number().int(),
  url: z.string(),
})

const KuanTopicSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  description: z.string(),
  logo: z.string(),
  cover: z.string(),
  url: z.string(),
  followers: z.number().int(),
  comments: z.number().int(),
  hotness: z.number().int(),
  rating: z.object({ score: z.number(), total: z.number().int() }),
  created: z.string(),
  createdAt: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const KuanSchema = z.object({
  topics: z.array(KuanTopicSchema),
  total: z.number().int(),
  updated: z.string(),
  updatedAt: z.number().int(),
})

const TeleplayItemSchema = z.object({
  rank: z.number().int(),
  title: z.string(),
  description: z.string(),
  score: z.number(),
  scoreText: z.string(),
  cover: z.string().nullable(),
  url: z.string(),
})

async function fetchTopHub(nodeId: string) {
  const html = await fetchText(`https://tophub.today/n/${nodeId}`)
  const $ = load(html)

  return $('table.table tbody tr')
    .toArray()
    .map((el, index) => {
      const row = $(el)
      const link = row.find('td').eq(1).find('a').first()
      return {
        rank: index + 1,
        title: link.text().trim(),
        url: link.attr('href') || '',
        score: row.find('td.ws').first().text().trim(),
      }
    })
    .filter((item) => item.title)
}

async function fetchRednote() {
  try {
    const body = await fetchJson<any>('https://edith.xiaohongshu.com/api/sns/v1/search/hot_list', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        referer: 'https://app.xhs.cn/',
      },
    })
    const items: any[] = body?.data?.items ?? []
    if (items.length) {
      return items.map((item, index) => ({
        rank: index + 1,
        title: String(item.title ?? ''),
        score: String(item.score ?? ''),
        wordType: String(item.word_type ?? ''),
        icon: String(item.icon ?? ''),
        url: `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(item.title ?? '')}&type=51`,
      }))
    }
  } catch {
    // 回退到聚合源
  }

  const list = await fetchTopHub('L4MdA5ldxD')
  return list.map((item) => ({
    rank: item.rank,
    title: item.title,
    score: item.score,
    wordType: '',
    icon: '',
    url: item.url,
  }))
}

async function fetchDongchedi() {
  const body = await fetchJson<any>(
    'https://www.dongchedi.com/motor/searchpage/launcher/main/v1/?aid=1839&app_name=auto_web_pc',
    { headers: { Referer: 'https://www.dongchedi.com/' } },
  )
  const board = ((body?.data?.rank_board ?? []) as any[]).find((item) => item.rank_code === 0)
  const list: any[] = board?.tops ?? []

  return list.map((item, index) => {
    const score = Number(item.score ?? 0) || 0
    return {
      rank: index + 1,
      title: String(item.title ?? ''),
      url: `https://www.dongchedi.com/search?keyword=${encodeURIComponent(item.title ?? '')}`,
      score,
      scoreText: score >= 10000 ? `${(score / 10000).toFixed(1)}w` : score ? String(score) : '',
    }
  })
}

function cleanHtml(html: string): string {
  if (!html) return ''
  return html
    .replace(/<!--\{(img|video):\d+\}-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

async function fetchQuark() {
  const api =
    'https://iflow.quark.cn/iflow/api/v1/article/aggregation?aggregation_id=16665090098771297825&count=50&bottom_pos=0'
  const body = await fetchJson<any>(api)
  const articles: any[] = body?.data?.articles ?? []

  return articles.map((article) => ({
    id: String(article.id ?? ''),
    title: String(article.title ?? ''),
    summary: String(article.summary ?? '')
      .replace(/[，；,;。]?(查看)?((更多)|(详情))(>>)?/, '。')
      .replace(/>>/, '。'),
    content: cleanHtml(article.content || ''),
    source: String(article.source_name ?? ''),
    cover: String(article.thumbnails?.[0]?.url || article.images?.[0]?.url || ''),
    images: ((article.images ?? []) as any[]).map((img) => ({
      url: String(img.url ?? ''),
      width: Number(img.width ?? 0) || 0,
      height: Number(img.height ?? 0) || 0,
      type: String(img.type || 'jpg'),
      ...(img.description ? { description: String(img.description) } : {}),
    })),
    category: Array.isArray(article.category) ? article.category : [],
    tags: Array.isArray(article.tags) ? article.tags : [],
    likeCount: Number(article.article_like_cnt ?? 0) || 0,
    shareCount: Number(article.share_cnt ?? 0) || 0,
    commentCount: Number(article.cmt_cnt ?? 0) || 0,
    published: article.publish_time ? dayjs(article.publish_time).tz(TZ_SHANGHAI).format() : '',
    publishedAt: Number(article.publish_time ?? 0) || 0,
    url: `https://123.quark.cn/detail?item_id=${article.id}`,
  }))
}

async function fetchKuan() {
  const now = Date.now()
  try {
    return await fetchKuanApi(now)
  } catch {
    const list = await fetchTopHub('12owD90vNV')
    return {
      topics: list.map((item, index) => ({
        id: Number(item.url.match(/\/(\d+)$/)?.[1] ?? index + 1),
        title: item.title,
        description: '',
        logo: '',
        cover: '',
        url: item.url,
        followers: 0,
        comments: 0,
        hotness: 0,
        rating: { score: 0, total: 0 },
        created: '',
        createdAt: 0,
        updated: dayjs(now).tz(TZ_SHANGHAI).format(),
        updatedAt: now,
      })),
      total: list.length,
      updated: dayjs(now).tz(TZ_SHANGHAI).format(),
      updatedAt: now,
    }
  }
}

async function fetchKuanApi(now: number) {
  const url = 'https://api.coolapk.com/v6/page/dataList?url=%23%2Ftopic%2FtagList'
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    'X-App-Id': 'com.coolapk.market',
    'X-App-Token': 'v3JDJ5JDEwJE5qaGpOMk0xTlRrdk1HRmpOVE13TmVLY203MlBIMG1vNWUxaWdUd2J1aXpQZ21GYWliSW5D',
    'X-App-Version': '15.5.1',
    'X-Api-Version': '15',
    'X-App-Device':
      '0UzMjlTZ1MWZyYDNlVTM3AyOzlXZr1CdzVGdgEDMw4CNxETMyIjLxE1SUByODhDRBJVO0AzMyAyOp1GZlJFI7kWbvFWaYByOgsDI7AyOhV2TqNXYVdWR3cXQ6hjZYNTWORkY5IXajZzbOl0bfpkaIVFR',
    'X-App-Supported': '2508251',
  }
  const body = await fetchJson<any>(url, { headers })
  const list: any[] = body?.data ?? []

  return {
    topics: list.map((item) => ({
      id: Number(item.id ?? 0),
      title: String(item.title ?? ''),
      description: String(item.description ?? ''),
      logo: String(item.logo ?? ''),
      cover: String(item.cover ?? ''),
      url: `https://www.coolapk.com${item.url ?? ''}`,
      followers: Number(item.follownum ?? 0) || 0,
      comments: Number(item.commentnum ?? 0) || 0,
      hotness: Number(item.hot_num ?? 0) || 0,
      rating: {
        score: Number.parseFloat(item.star_average_score) || 0,
        total: Number(item.star_total_count ?? 0) || 0,
      },
      created: item.dateline
        ? dayjs(item.dateline * 1000)
            .tz(TZ_SHANGHAI)
            .format()
        : '',
      createdAt: Number(item.dateline ?? 0) * 1000,
      updated: item.lastupdate
        ? dayjs(item.lastupdate * 1000)
            .tz(TZ_SHANGHAI)
            .format()
        : '',
      updatedAt: Number(item.lastupdate ?? 0) * 1000,
    })),
    total: list.length,
    updated: dayjs(now).tz(TZ_SHANGHAI).format(),
    updatedAt: now,
  }
}

async function fetchBaiduTeleplay() {
  const html = await fetchText('https://top.baidu.com/board?tab=teleplay')
  const raw = html.match(/<!--s-data:(.*?)-->/s)?.[1] ?? '{}'
  const data: any[] = JSON.parse(raw.replace(/\\-/g, '-'))?.data?.cards?.[0]?.content ?? []

  return data.map((item, index) => {
    const score = Number.parseInt(item.hotScore ?? '0', 10) || 0
    return {
      rank: index + 1,
      title: String(item.word ?? ''),
      description: String(item.desc ?? ''),
      score,
      scoreText: formatScore(score),
      cover: item.img || null,
      url: String(item.url ?? '').startsWith('http') ? item.url : `https://www.baidu.com${item.url ?? ''}`,
    }
  })
}

const rednoteRoute = createRouteConfig(
  '/hot/rednote',
  '小红书热点',
  '获取小红书实时热点。',
  RednoteItemSchema,
  '小红书热点列表',
)
const dongchediRoute = createRouteConfig(
  '/hot/dongchedi',
  '懂车帝热搜',
  '获取懂车帝实时热搜。',
  DongchediItemSchema,
  '懂车帝热搜列表',
)
const quarkRoute = createRouteConfig('/hot/quark', '夸克热点', '获取夸克热点文章。', QuarkItemSchema, '夸克热点列表')
const teleplayRoute = createRouteConfig(
  '/hot/baidu/teleplay',
  '百度电视剧榜',
  '获取百度电视剧榜单。',
  TeleplayItemSchema,
  '百度电视剧榜单',
)
const kuanRoute = createRoute({
  method: 'get',
  path: '/hot/kuan',
  summary: '酷安热门话题',
  description: '获取酷安热门话题列表。',
  request: { query: CacheQuerySchema },
  responses: {
    200: {
      description: '酷安热门话题',
      content: {
        'application/json': {
          schema: z.object({ data: KuanSchema, meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    502: errorResponse('上游服务请求失败'),
  },
})

hotRouter.openapi(rednoteRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:rednote', CACHE_TTL, fetchRednote, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('小红书实时热点', (item) => item.score),
  )
})

hotRouter.openapi(dongchediRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:dongchedi', CACHE_TTL, fetchDongchedi, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('懂车帝热搜', (item) => item.scoreText),
  )
})

hotRouter.openapi(quarkRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:quark', CACHE_TTL, fetchQuark, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('夸克热点', (item) => item.source),
  )
})

hotRouter.openapi(teleplayRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const items = await withCache('hot:baidu:teleplay', CACHE_TTL, fetchBaiduTeleplay, forceUpdate)
  return respondJson(
    c,
    items,
    hotViews('百度电视剧榜单', (item) => item.scoreText),
  )
})

hotRouter.openapi(kuanRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const data = await withCache('hot:kuan', CACHE_TTL, fetchKuan, forceUpdate)
  return respondJson(c, data, {
    text: (value) => `酷安热门话题\n\n${value.topics.map((item, index) => `${index + 1}. ${item.title}`).join('\n')}`,
    markdown: (value) =>
      `# 酷安热门话题\n\n${value.topics
        .slice(0, 20)
        .map(
          (item, index) =>
            `${index + 1}. [${item.title}](${item.url}) — 热度 ${item.hotness} | 关注 ${item.followers} | 评论 ${item.comments}`,
        )
        .join('\n')}\n\n*更新时间: ${value.updated}*`,
  })
})
