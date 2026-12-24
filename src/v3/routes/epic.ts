import { createRoute, type OpenAPIHono } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { GameSchema, getEpicFreeGames } from '../services/epic.ts'

const route = createRoute({
  method: 'get',
  path: '/epic',
  tags: ['实用工具'],
  summary: 'Epic Games 免费游戏',
  description: '获取 Epic Games 商店当前和即将免费的游戏列表。',
  request: { query: CacheQuerySchema },
  responses: {
    200: successResponse(GameSchema.array(), 'Epic Games 免费游戏列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

const formatTimestamp = (ts: number) => (ts ? dayjs(ts).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : '')

export function registerEpicRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { forceUpdate } = c.req.valid('query')
    const games = await getEpicFreeGames(forceUpdate)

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
    })
  })
}
