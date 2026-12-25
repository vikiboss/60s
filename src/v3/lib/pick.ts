import { HTTPException } from 'hono/http-exception'

export function pickById<T>(items: T[], id: string | undefined, label: string): { id: string; item: T } {
  if (id === undefined) {
    const randomIndex = Math.floor(Math.random() * items.length)
    return { id: String(randomIndex), item: items[randomIndex] }
  }

  const index = Number(id)
  if (!Number.isInteger(index) || index < 0 || index >= items.length) {
    throw new HTTPException(404, { message: `未找到 ID 为 ${id} 的${label}` })
  }

  return { id: String(index), item: items[index] }
}
