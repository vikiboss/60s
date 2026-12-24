import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getQQProfile, QQUserSchema } from '../services/qq-profile.ts'

const route = createRoute({
  method: 'get',
  path: '/qq-profile',
  tags: ['实用工具'],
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
    200: successResponse(QQUserSchema, 'QQ 用户资料'),
    400: errorResponse('参数错误'),
    502: errorResponse('获取 QQ 用户信息失败'),
  },
})

export function registerQqProfileRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { qq, size } = c.req.valid('query')
    const result = await getQQProfile(qq, size)

    return respondJson(c, result, {
      text: (value) => value.nickname,
    })
  })
}
