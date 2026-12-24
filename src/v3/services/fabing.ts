import { z } from '@hono/zod-openapi'

import fabingData from '../data/fabing.json' with { type: 'json' }
import { pickByIndex } from '../lib/pick.ts'

export const FabingSchema = z.object({
  index: z.number().int(),
  saying: z.string(),
})

export function getFabing(name = '主人', id?: number) {
  const picked = pickByIndex(fabingData, id, '发病文学')
  return { index: picked.index, saying: picked.item.replaceAll('[name]', name) }
}
