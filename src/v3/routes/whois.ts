import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { getWhois, WhoisSchema } from '../services/whois.ts'

const route = createRoute({
  method: 'get',
  path: '/whois',
  summary: 'WHOIS 查询',
  description: '查询域名 WHOIS / RDAP 注册信息。',
  request: {
    query: z.object({
      domain: z.string().trim().min(1).openapi({ description: '域名，例如 example.com' }),
    }),
  },
  responses: {
    200: successResponse(WhoisSchema, 'WHOIS 查询结果'),
    404: errorResponse('域名未找到或未注册'),
    502: errorResponse('WHOIS 查询失败'),
  },
})

const formatDnssec = (dnssec: boolean | string) =>
  typeof dnssec === 'boolean' ? (dnssec ? '已签名' : '未签名') : dnssec

export function registerWhoisRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { domain } = c.req.valid('query')
    const data = await getWhois(domain)

    return respondJson(c, data, {
      text: (value) =>
        [
          `域名: ${value.unicodeDomain || value.domain}`,
          value.punycodeDomain && `Punycode: ${value.punycodeDomain}`,
          `状态: ${value.status.join(', ') || '未知'}`,
          `注册商: ${value.registrar || '未知'}`,
          `注册人: ${value.registrant.organization || value.registrant.name || '未知'}`,
          value.registrant.email && `邮箱: ${value.registrant.email}`,
          value.registrant.country && `国家: ${value.registrant.country}`,
          `DNS服务器: ${value.nameservers.join(', ') || '未知'}`,
          `DNSSEC: ${formatDnssec(value.dnssec)}`,
          `注册时间: ${value.created || '未知'}`,
          value.durationDesc && `注册时长: ${value.durationDesc}`,
          `更新时间: ${value.updated || '未知'}`,
          `过期时间: ${value.expires || '未知'}`,
        ]
          .filter(Boolean)
          .join('\n'),
    })
  })
}
