import { HTTPException } from 'hono/http-exception'

export function pickByIndex<T>(items: T[], index: number | undefined, label: string): { index: number; item: T } {
  if (index === undefined) {
    const randomIndex = Math.floor(Math.random() * items.length)
    return { index: randomIndex, item: items[randomIndex] }
  }

  if (index >= items.length) {
    throw new HTTPException(404, { message: `未找到索引为 ${index} 的${label}` })
  }

  return { index, item: items[index] }
}
