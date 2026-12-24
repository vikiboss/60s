import { z } from '@hono/zod-openapi'

import luckData from '../data/luck.json' with { type: 'json' }
import { pickByIndex } from '../lib/pick.ts'

export const LuckSchema = z
  .object({
    index: z.number().int(),
    title: z.string(),
    rank: z.number().int(),
    tip: z.string(),
  })
  .openapi('Luck')

export function getLuck(index?: number) {
  const picked = pickByIndex(luckData, index, '运势')
  const tip = picked.item.content[Math.floor(Math.random() * picked.item.content.length)]
  return {
    index: picked.index,
    title: picked.item['good-luck'],
    rank: picked.item.rank,
    tip,
  }
}
