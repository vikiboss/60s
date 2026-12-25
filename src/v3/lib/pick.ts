import { HTTPException } from 'hono/http-exception'

export function pickById<T>(items: T[], id: number | undefined, label: string): { id: number; item: T } {
  if (id === undefined) {
    const randomId = Math.floor(Math.random() * items.length)
    return { id: randomId, item: items[randomId] }
  }

  if (id >= items.length) {
    throw new HTTPException(404, { message: `未找到 ID 为 ${id} 的${label}` })
  }

  return { id, item: items[id] }
}
