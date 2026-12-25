import hitokotoData from '../data/hitokoto.json' with { type: 'json' }
import { pickById } from '../lib/pick.ts'

export function getHitokoto(id?: number) {
  const picked = pickById(hitokotoData, id, '一言')
  return { id: picked.id, text: picked.item }
}
