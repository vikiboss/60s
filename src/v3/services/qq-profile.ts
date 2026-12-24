import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { fetchText } from '../lib/fetch.ts'

export const QQUserSchema = z.object({
  qq: z.string(),
  nickname: z.string(),
  avatarUrl: z.string(),
  avatarSize: z.number().int(),
})

export async function getQQProfile(qq: string, size: number) {
  let text: string
  try {
    text = await fetchText(`https://users.qzone.qq.com/fcg-bin/cgi_get_portrait.fcg?uins=${qq}`)
  } catch {
    throw new HTTPException(502, { message: '获取 QQ 用户信息失败' })
  }

  const jsonMatch = text.match(/(?:portraitCallBack|_Callback)\(([\s\S]*?)\)/)
  if (!jsonMatch) {
    throw new HTTPException(502, { message: `解析 QQ 用户信息失败，可能被腾讯 WAF 拦截，返回内容：${text}` })
  }

  let data: any
  try {
    data = JSON.parse(jsonMatch[1])
  } catch {
    throw new HTTPException(502, { message: '解析 QQ 用户信息失败' })
  }

  const nickname = data?.[qq]?.[6] || ''
  const avatarUrl = `https://q.qlogo.cn/headimg_dl?dst_uin=${qq}&spec=${size}`
  return { qq, nickname, avatarUrl, avatarSize: size }
}
