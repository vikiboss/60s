import { Common } from '../../common.ts'
import answerData from './answer.json' with { type: 'json' }

import type { ApiHandler } from '../../core/context.ts'

class ServiceAnswer {
  handle(): ApiHandler {
    return async (ctx) => {
      const id = await ctx.value('id')

      let result: any

      if (id) {
        // 获取指定ID的答案
        const index = parseInt(id)
        if (index >= 0 && index < answerData.length) {
          result = answerData[index]
        } else {
          return ctx.json(null, 404, `未找到ID为 ${index} 的答案`)
        }
      } else {
        // 随机获取答案（默认行为）
        result = Common.randomItem(answerData)
      }

      return ctx.send({
        text: () => result.answer,
        markdown: () =>
          `# 答案之书\n\n## ${result.answer}\n\n---\n\n*第 ${answerData.findIndex((item) => item === result) + 1} 条答案*`,
        json: () =>
          Common.buildJson({
            ...result,
            index: answerData.findIndex((item) => item === result),
          }),
      })
    }
  }
}

export const serviceAnswer = new ServiceAnswer()
