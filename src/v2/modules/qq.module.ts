import { Common } from '../common.ts'

import type { ApiHandler } from '../core/context.ts'

class ServiceQQ {
  handle(): ApiHandler {
    return async (ctx) => {
      const qq = await ctx.value('qq')
      const size = +((await ctx.value('size')) || 0)

      if (!qq) {
        return ctx.requireArguments('qq')
      }

      if (!/^\d{5,11}$/.test(qq)) {
        return ctx.json(null, 400, '无效的 QQ 号码')
      }

      const validSizes = [0, 40, 100, 160, 640]

      if (!validSizes.includes(size)) {
        return ctx.json(null, 400, `无效的 size 参数。必须是以下之一: ${validSizes.join(', ')}`)
      }

      const data = await this.#fetch(qq, size)

      if (ctx.encoding === 'image') {
        return ctx.redirect(data.avatar_url)
      }

      return ctx.send({
        text: () => data.nickname,
        markdown: () =>
          `# 👤 QQ 用户信息\n\n![${data.nickname}](${data.avatar_url})\n\n**昵称**: ${data.nickname}\n\n**QQ 号**: ${data.qq}\n\n**头像尺寸**: ${data.avatar_size}px`,
        json: () => Common.buildJson(data),
      })
    }
  }

  async #fetch(qq: string, size: number): Promise<QQUserInfo> {
    const options = { headers: { 'User-Agent': Common.chromeUA } }

    try {
      const api = `https://users.qzone.qq.com/fcg-bin/cgi_get_portrait.fcg?uins=${qq}`
      const response = await fetch(api, options)
      const text = await response.text()

      const jsonMatch = text.match(/portraitCallBack\((.*?)\)/)

      if (!jsonMatch) {
        throw new Error(`解析 QQ 用户信息失败，可能被腾讯 WAF 拦截，返回内容：${text}`)
      }

      const data = JSON.parse(jsonMatch[1])
      const userKey = qq.toString()
      const userInfo = data[userKey]
      const nickname = userInfo?.[6] || ''

      const avatar = `https://q.qlogo.cn/headimg_dl?dst_uin=${qq}&spec=${size}`

      return {
        qq,
        nickname,
        avatar_url: avatar,
        avatar_size: size,
      }
    } catch (error) {
      throw new Error(`获取 QQ 用户信息失败: ${error}`)
    }
  }
}

export const serviceQQ = new ServiceQQ()

interface QQUserInfo {
  qq: string
  nickname: string
  avatar_url: string
  avatar_size: number
}
