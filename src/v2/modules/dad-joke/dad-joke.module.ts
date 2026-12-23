import { Common } from '../../common.ts'
import dadJokeList from './dad-joke.json' with { type: 'json' }

import type { ApiHandler } from '../../core/context.ts'

class ServiceDadJoke {
  handle(): ApiHandler {
    return async (ctx) => {
      const id = await ctx.value('id')

      let result: string

      if (id) {
        // 获取指定 ID 的冷笑话
        const index = parseInt(id)
        if (index >= 0 && index < dadJokeList.length) {
          result = dadJokeList[index]
        } else {
          return ctx.json(null, 404, `未找到 ID 为 ${index} 的冷笑话`)
        }
      } else {
        // 随机获取冷笑话（默认行为）
        result = Common.randomItem(dadJokeList)
      }

      return ctx.send({
        text: () => result,
        markdown: () =>
          `# 😂 Dad Joke\n\n${result}\n\n---\n\n*#${dadJokeList.findIndex((item) => item === result) + 1}*`,
        json: () =>
          Common.buildJson({
            index: dadJokeList.findIndex((item) => item === result),
            content: result,
          }),
      })
    }
  }
}

export const serviceDadJoke = new ServiceDadJoke()
