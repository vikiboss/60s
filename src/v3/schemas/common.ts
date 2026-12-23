import { z } from '@hono/zod-openapi'

export const MetaSchema = z
  .object({
    requestId: z.string().openapi({ description: '请求 ID，用于日志追踪' }),
    timestamp: z.string().openapi({ description: '响应时间（ISO 8601）' }),
  })
  .openapi('Meta')
