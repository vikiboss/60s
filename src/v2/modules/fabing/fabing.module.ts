import { Common } from '../../common.ts'
import fabingData from './fabing.json' with { type: 'json' }

import type { ApiHandler } from '../../core/context.ts'

class ServiceFabing {
  handle(): ApiHandler {
    return async (ctx) => {
      const name = (await ctx.value('name')) || '主人'
      const id = await ctx.value('id')

      let result: string

      if (id) {
        // 获取指定ID的发病文学
        const index = parseInt(id)
        if (index >= 0 && index < fabingData.length) {
          result = fabingData[index].replaceAll('[name]', name)
        } else {
          return ctx.json(null, 404, `未找到ID为 ${index} 的发病文学`)
        }
      } else {
        // 随机获取发病文学（默认行为）
        result = Common.randomItem(fabingData).replaceAll('[name]', name)
      }

      return ctx.send({
        text: () => result,
        markdown: () => `# 💝 发病文学\n\n${result}\n\n---\n\n*献给: **${name}***`,
        json: () =>
          Common.buildJson({
            index: fabingData.findIndex((item) => item.replaceAll('[name]', name) === result),
            saying: result,
          }),
      })
    }
  }
}

export const serviceFabing = new ServiceFabing()
