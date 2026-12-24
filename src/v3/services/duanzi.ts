import { z } from '@hono/zod-openapi'

import duanziData from '../data/duanzi.json' with { type: 'json' }
import { pickByIndex } from '../lib/pick.ts'

export const TextItemSchema = z.object({
  index: z.number().int(),
  text: z.string(),
})

export function getDuanzi(index?: number) {
  const picked = pickByIndex(duanziData, index, '段子')
  return { index: picked.index, text: picked.item }
}
