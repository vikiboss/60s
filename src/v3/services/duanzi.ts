import duanziData from '../data/duanzi.json' with { type: 'json' }
import { pickById } from '../lib/pick.ts'

export function getDuanzi(id?: number) {
  const picked = pickById(duanziData, id, '段子')
  return { id: picked.id, text: picked.item }
}
