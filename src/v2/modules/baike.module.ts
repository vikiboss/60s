import { Common } from '../common.ts'

import type { ApiHandler } from '../core/context.ts'

class ServiceBaike {
  handle(): ApiHandler {
    return async (ctx) => {
      const word = await ctx.value('word')

      if (!word) {
        return ctx.requireArguments('word')
      }

      try {
        const data = await this.#fetch(word)

        return ctx.send({
          text: () => `${data.title}: ${data.abstract} (详情: ${data.link})`,
          markdown: () =>
            `# 📖 ${data.title}\n\n${data.description ? `> ${data.description}\n\n` : ''}${data.cover ? `![${data.title}](${data.cover})\n\n` : ''}## 摘要\n\n${data.abstract}\n\n${data.has_other ? '**注**: 该词条有其他义项\n\n' : ''}[查看完整词条](${data.link})`,
          json: () => Common.buildJson(data),
        })
      } catch {
        return ctx.json(null, 404, '未找到相关词条')
      }
    }
  }

  async #fetchRaw(item: string) {
    const api = new URL('https://baike.baidu.com/api/openapi/BaikeLemmaCardApi')

    api.searchParams.set('appid', '379020')
    api.searchParams.set('bk_key', item)

    const data = (await (await fetch(api)).json()) as BaikeData

    if (!data?.title) {
      throw new Error('未找到相关词条')
    }

    return data
  }

  async #fetch(item: string) {
    const data = await this.#fetchRaw(item)
      .catch(() => this.#fetchRaw(item))
      .catch(() => this.#fetchRaw(item))

    return {
      title: data.title,
      description: data.desc,
      abstract: data.abstract,
      cover: data.image,
      has_other: !!data.hasOther,
      link: data.url,
    }
  }
}

export const serviceBaike = new ServiceBaike()

interface BaikeData {
  id: number
  subLemmaId: number
  newLemmaId: number
  key: string
  desc: string
  title: string
  card: Array<{
    key: string
    name: string
    value: string[]
    format: string[]
  }>
  image: string
  src: string
  imageHeight: number
  imageWidth: number
  isSummaryPic: string
  abstract: string
  moduleIds: number[]
  url: string
  wapUrl: string
  hasOther: number
  totalUrl: string
  catalog: string[]
  wapCatalog: string[]
  logo: string
  copyrights: string
  customImg: string
  redirect: any[]
}
