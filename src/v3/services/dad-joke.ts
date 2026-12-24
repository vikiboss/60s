import { z } from '@hono/zod-openapi'

import dadJokeData from '../data/dad-joke.json' with { type: 'json' }
import { pickByIndex } from '../lib/pick.ts'

export const TextItemSchema = z.object({
  index: z.number().int(),
  text: z.string(),
})

export function getDadJoke(index?: number) {
  const picked = pickByIndex(dadJokeData, index, '冷笑话')
  return { index: picked.index, text: picked.item }
}
