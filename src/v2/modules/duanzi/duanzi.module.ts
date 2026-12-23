import { Common } from '../../common.ts'
import duanziData from './duanzi.json' with { type: 'json' }

import type { ApiHandler } from '../../core/context.ts'

class ServiceDuanzi {
  handle(): ApiHandler {
    return async (ctx) => {
      const id = await ctx.value('id')

      let result: string

      if (id) {
        // 获取指定ID的段子
        const index = parseInt(id)
        if (index >= 0 && index < duanziData.length) {
          result = duanziData[index]
        } else {
          return ctx.json(null, 404, `未找到ID为 ${index} 的段子`)
        }
      } else {
        // 随机获取段子（默认行为）
        result = Common.randomItem(duanziData)
      }

      return ctx.send({
        text: () => result,
        markdown: () =>
          `# 😄 段子\n\n${result}\n\n---\n\n*第 ${duanziData.findIndex((item) => item === result) + 1} 条段子*`,
        json: () =>
          Common.buildJson({
            index: duanziData.findIndex((item) => item === result),
            duanzi: result,
          }),
      })
    }
  }
}

export const serviceDuanzi = new ServiceDuanzi()
