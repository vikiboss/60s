import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import awesomeJsData from '../data/awesome-js.json' with { type: 'json' }

export const QuestionSchema = z
  .object({
    id: z.string(),
    question: z.string(),
    code: z.string(),
    options: z.array(z.string()),
    answer: z.string(),
    explanation: z.string(),
  })
  .openapi('AwesomeJsQuestion')

export function getAwesomeJsQuestion(id?: string) {
  const item = id
    ? awesomeJsData.find((entry) => String(entry.id) === id)
    : awesomeJsData[Math.floor(Math.random() * awesomeJsData.length)]

  if (!item) throw new HTTPException(404, { message: `未找到 ID 为 ${id} 的题目` })

  return { ...item, id: String(item.id), code: item.code ?? '' }
}
