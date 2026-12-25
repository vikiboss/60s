import luckData from '../data/luck.json' with { type: 'json' }
import { pickById } from '../lib/pick.ts'

export function getLuck(id?: string) {
  const picked = pickById(luckData, id, '运势')
  const tip = picked.item.content[Math.floor(Math.random() * picked.item.content.length)]
  return {
    id: picked.id,
    text: `${picked.item['good-luck']}: ${tip}`,
  }
}
