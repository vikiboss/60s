import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { HOT_CACHE_TTL } from '../lib/hot.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const QuarkItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  content: z.string(),
  source: z.string(),
  cover: z.string(),
  images: z.array(
    z.object({
      url: z.string(),
      width: z.number(),
      height: z.number(),
      type: z.string(),
      description: z.string(),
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
    description: String(article.summary ?? '')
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
      description: String(img.description ?? ''),
    })),
    category: Array.isArray(article.category) ? article.category : [],
    tags: Array.isArray(article.tags) ? article.tags : [],
    likeCount: Number(article.article_like_cnt ?? 0) || 0,
    shareCount: Number(article.share_cnt ?? 0) || 0,
    commentCount: Number(article.cmt_cnt ?? 0) || 0,
    published: article.publish_time ? dayjs(article.publish_time).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : '',
    publishedAt: Number(article.publish_time ?? 0) || 0,
    url: `https://123.quark.cn/detail?item_id=${article.id}`,
  }))
}

export function getQuarkHot(forceUpdate = false) {
  return withCache('hot:quark', HOT_CACHE_TTL, fetchQuark, forceUpdate)
}
