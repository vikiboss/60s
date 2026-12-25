import { Common } from '../common.ts'

import type { ApiHandler } from '../core/context.ts'

class ServiceKfc {
  private lastFetchTime = 0
  private cacheDuration = 1 * 24 * 60 * 60 * 1000 // 缓存 1 天
  private cache: string[] = []

  handle(): ApiHandler {
    return async (ctx) => {
      const list = await this.#fetch()
      const result = Common.randomItem(list)

      return ctx.send({
        text: () => result,
        markdown: () =>
          `# 🍗 疯狂星期四文案\n\n${result}\n\n---\n\n*v50 文案第 ${list.findIndex((item: string) => item === result) + 1} 条*`,
        json: () =>
          Common.buildJson({
            index: list.findIndex((item: string) => item === result),
            kfc: result,
          }),
      })
    }
  }

  async #fetch() {
    if (this.cache && Date.now() - this.lastFetchTime <= this.cacheDuration) {
      return this.cache
    }

    const response = await Common.tryRepoUrl({
      repo: 'vikiboss/v50',
      path: 'static/v50.json',
      alternatives: [`https://v50.deno.dev/list`],
    })

    if (!response) return []

    const data = (await response.json()) as string[]

    if (data?.length > 0) {
      this.cache = data
      this.lastFetchTime = Date.now()
    }

    return data || []
  }
}

export const serviceKfc = new ServiceKfc()
