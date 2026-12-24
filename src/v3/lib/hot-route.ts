import { createRoute, z } from '@hono/zod-openapi'

import { errorResponse, successResponse } from './openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'

export function createHotRoute(
  path: string,
  summary: string,
  description: string,
  itemSchema: z.ZodType,
  itemDescription: string,
) {
  return createRoute({
    method: 'get',
    path,
    tags: ['热搜榜单'],
    summary,
    description,
    request: { query: CacheQuerySchema },
    responses: {
      200: successResponse(z.array(itemSchema), itemDescription),
      502: errorResponse('上游服务请求失败'),
    },
  })
}

export function hotViews<T extends { title: string; url: string }>(title: string, note?: (item: T) => string) {
  return {
    text: (items: T[]) =>
      `${title}\n\n${items.map((item, index) => `${index + 1}. ${item.title}${note ? ` (${note(item)})` : ''}`).join('\n')}`,
  }
}
