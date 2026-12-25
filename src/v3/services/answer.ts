import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import answerData from '../data/answer.json' with { type: 'json' }

export const AnswerSchema = z
  .object({
    id: z.string(),
    answer: z.string(),
    answerEn: z.string(),
  })
  .openapi('Answer')

export function getAnswer(id?: string) {
  const item = id
    ? answerData.find((entry) => entry.id === id)
    : answerData[Math.floor(Math.random() * answerData.length)]

  if (!item) throw new HTTPException(404, { message: `未找到 ID 为 ${id} 的答案` })

  return { id: item.id, answer: item.answer, answerEn: item.answer_en }
}
