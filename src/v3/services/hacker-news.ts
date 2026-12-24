import { z } from '@hono/zod-openapi'

import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'

const CACHE_TTL = 10 * 60 * 1000
export const HACKER_LABELS = { top: '热门文章', new: '最新文章', best: '最佳文章' } as const
export type HackerNewsType = keyof typeof HACKER_LABELS

export const HackerNewsItemSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  url: z.string(),
  hnUrl: z.string(),
  score: z.number().int(),
  author: z.string(),
  comments: z.number().int(),
  createdAt: z.string(),
})

async function fetchHackerNews(type: HackerNewsType, limit: number) {
  const ids = await fetchJson<number[]>(`https://hacker-news.firebaseio.com/v0/${type}stories.json`)
  const stories = await Promise.all(
    ids.slice(0, limit).map((id) => fetchJson<any>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)),
  )

  return stories
    .filter((story) => story?.type === 'story' && story?.title)
    .map((story) => {
      const hnUrl = `https://news.ycombinator.com/item?id=${story.id}`
      return {
        id: story.id,
        title: story.title,
        url: story.url || hnUrl,
        hnUrl,
        score: story.score ?? 0,
        author: story.by ?? '',
        comments: story.descendants ?? 0,
        createdAt: dayjs((story.time ?? 0) * 1000)
          .tz(TZ_SHANGHAI)
          .format(),
      }
    })
}

export function getHackerNews(type: HackerNewsType, limit: number, forceUpdate = false) {
  return withCache(`news:hacker:${type}:${limit}`, CACHE_TTL, () => fetchHackerNews(type, limit), forceUpdate)
}
