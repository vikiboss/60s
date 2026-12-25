import { z } from '@hono/zod-openapi'

export const CacheQuerySchema = z.object({
  forceUpdate: z.stringbool().optional().default(false).openapi({ description: '忽略缓存强制更新，默认 false' }),
})

export const HotQuerySchema = CacheQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(50).default(10).openapi({ description: '返回条数，1-50，默认 10' }),
})

export const TextItemSchema = z.object({
  id: z.number().int(),
  text: z.string(),
})
