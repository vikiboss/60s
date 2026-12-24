import { z } from '@hono/zod-openapi'

import hitokotoData from '../data/hitokoto.json' with { type: 'json' }
import { pickByIndex } from '../lib/pick.ts'

export const TextItemSchema = z.object({
  index: z.number().int(),
  text: z.string(),
})

export function getHitokoto(index?: number) {
  const picked = pickByIndex(hitokotoData, index, '一言')
  return { index: picked.index, text: picked.item }
}
