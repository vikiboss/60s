import { type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { createHotRoute } from '../lib/hot-route.ts'
import { respondJson } from '../lib/respond.ts'
import {
  type DoubanCategory,
  DoubanWeeklyItemSchema,
  getDoubanWeekly,
  getDoubanWeeklyTitle,
} from '../services/douban.ts'

const boards: Array<{ category: DoubanCategory; path: string }> = [
  { category: 'movie', path: '/douban/movie' },
  { category: 'tv', path: '/douban/tv' },
  { category: 'tv_global', path: '/douban/tv-global' },
  { category: 'show', path: '/douban/show' },
  { category: 'show_global', path: '/douban/show-global' },
]

const routes = boards.map((item) => {
  const title = getDoubanWeeklyTitle(item.category)
  return {
    ...item,
    title,
    route: createHotRoute(item.path, `豆瓣${title}`, `获取豆瓣${title}。`, DoubanWeeklyItemSchema, `豆瓣${title}列表`),
  }
})

export function registerDoubanRoute(app: OpenAPIHono<V3Env>) {
  for (const { category, title, route } of routes) {
    app.openapi(route, async (c) => {
      const { limit, forceUpdate } = c.req.valid('query')
      const items = (await getDoubanWeekly(category, forceUpdate)).slice(0, limit)

      return respondJson(c, items, {
        text: (value) =>
          `豆瓣${title}\n\n${value
            .map((item, index) => {
              const rating = item.rating ? `⭐${item.rating}` : '暂无评分'
              return `${index + 1}. ${item.title} ${rating}\n   ${item.cardSubtitle}`
            })
            .join('\n')}\n\n数据来源：豆瓣`,
      })
    })
  }
}
