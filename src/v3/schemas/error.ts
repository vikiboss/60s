import { z } from '@hono/zod-openapi'

import { MetaSchema } from './common.ts'

export const ErrorSchema = z
  .object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      details: z.unknown().optional(),
    }),
    meta: MetaSchema,
  })
  .openapi('Error')
