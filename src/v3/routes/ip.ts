import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getIpInfo, getIpInfoSchema } from '../services/ip.ts'

const route = createRoute({
  method: 'get',
  path: '/ip',
  tags: ['实用工具'],
  summary: 'IP 查询',
  description: '查询指定 IP 或当前请求来源 IP 的地理与网络信息。',
  request: {
    query: z.object({
      ip: z.string().trim().optional().openapi({ description: '要查询的 IP 地址，不传则自动识别客户端 IP' }),
    }),
  },
  responses: {
    200: successResponse(getIpInfoSchema(), 'IP 信息'),
    502: errorResponse('上游服务请求失败'),
  },
})

export function registerIpRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { ip: inputIp } = c.req.valid('query')
    const data = await getIpInfo(inputIp, c.req.raw.headers)

    return respondJson(c, data, {
      text: (value) => value.ip,
    })
  })
}
