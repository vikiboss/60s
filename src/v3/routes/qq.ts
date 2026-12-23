import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import type { V3Env } from '../env.ts'
import { fetchText } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const QQUserSchema = z.object({
  qq: z.string(),
  nickname: z.string(),
  avatarUrl: z.string(),
  avatarSize: z.number().int(),
})

const route = createRoute({
  method: 'get',
  path: '/tool/qq/profile',
  summary: 'QQ 用户资料',
  description: '获取 QQ 用户的昵称与头像地址。',
  request: {
    query: z.object({
      qq: z
        .string()
        .trim()
        .regex(/^\d{5,11}$/, '无效的 QQ 号码'),
      size: z.coerce
        .number()
        .int()
        .refine((value) => [0, 40, 100, 160, 640].includes(value), '无效的 size 参数，必须是 0、40、100、160、640 之一')
        .optional()
        .default(0)
        .openapi({ description: '头像尺寸，可选 0/40/100/160/640，默认 0' }),
    }),
  },
  responses: {
    200: {
      description: 'QQ 用户资料',
      content: {
        'application/json': { schema: z.object({ data: QQUserSchema, meta: MetaSchema }) },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    400: { description: '参数错误', content: { 'application/json': { schema: ErrorSchema } } },
    502: { description: '获取 QQ 用户信息失败', content: { 'application/json': { schema: ErrorSchema } } },
  },
})

export const qqRouter = new OpenAPIHono<V3Env>()

qqRouter.openapi(route, async (c) => {
  const { qq, size } = c.req.valid('query')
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
  const result = { qq, nickname, avatarUrl, avatarSize: size }

  return respondJson(c, result, {
    text: (value) => value.nickname,
    markdown: (value) =>
      `# QQ 用户信息\n\n![${value.nickname}](${value.avatarUrl})\n\n**昵称**: ${value.nickname}\n\n**QQ 号**: ${value.qq}\n\n**头像尺寸**: ${value.avatarSize}px`,
  })
})
