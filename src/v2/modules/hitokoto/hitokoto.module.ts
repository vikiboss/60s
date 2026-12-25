import { Common } from '../../common.ts'
import hitokotoData from './hitokoto.json' with { type: 'json' }

import type { ApiHandler } from '../../core/context.ts'

class ServiceHitokoto {
  handle(): ApiHandler {
    return async (ctx) => {
      const id = await ctx.value('id')

      let result: string

      if (id) {
        // 获取指定ID的句子
        const index = parseInt(id)
        if (index >= 0 && index < hitokotoData.length) {
          result = hitokotoData[index]
        } else {
          return ctx.json(null, 404, `未找到ID为 ${index} 的句子`)
        }
      } else {
        // 随机获取句子（默认行为）
        result = Common.randomItem(hitokotoData)
      }

      return ctx.send({
        text: () => result,
        markdown: () =>
          `# 一言\n\n> ${result}\n\n---\n\n*第 ${hitokotoData.findIndex((item) => item === result) + 1} 条*`,
        json: () =>
          Common.buildJson({
            index: hitokotoData.findIndex((item) => item === result),
            hitokoto: result,
          }),
      })
    }
  }
}

export const serviceHitokoto = new ServiceHitokoto()
