import { z } from '@hono/zod-openapi'

export const MetaSchema = z
  .object({
    id: z.string().openapi({ description: '请求 ID，用于日志追踪' }),
    ts: z.number().int().openapi({ description: '响应时间戳（毫秒）' }),
  })
  .openapi('Meta')

export const CacheQuerySchema = z.object({
  forceUpdate: z.stringbool().optional().default(false).openapi({ description: '忽略缓存强制更新，默认 false' }),
})
