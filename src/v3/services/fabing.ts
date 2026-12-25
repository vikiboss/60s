import fabingData from '../data/fabing.json' with { type: 'json' }
import { pickById } from '../lib/pick.ts'

export function getFabing(name = '主人', id?: number) {
  const picked = pickById(fabingData, id, '发病文学')
  return { id: picked.id, text: picked.item.replaceAll('[name]', name) }
}
