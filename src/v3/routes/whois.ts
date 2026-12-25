import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { errorResponse, successResponse } from '../lib/openapi.ts'
import { CacheQuerySchema } from '../schemas/common.ts'
import { getWhois, isValidDomain, WhoisSchema } from '../services/whois.ts'

const route = createRoute({
  method: 'get',
  path: '/whois',
  tags: ['实用工具'],
  summary: 'WHOIS 查询',
  description: '查询域名 WHOIS / RDAP 注册信息，优先使用官方 RDAP 并回退 WHOIS，传 forceUpdate=1 可强制刷新。',
  request: {
    query: CacheQuerySchema.extend({
      domain: z
        .string()
        .trim()
        .min(1)
        .refine(isValidDomain, '域名格式不正确，例如：example.com')
        .openapi({ description: '域名，例如 example.com（支持中文域名，子域名自动归并为主域名）' }),
    }),
  },
  responses: {
    200: successResponse(WhoisSchema, 'WHOIS 查询结果'),
    400: errorResponse('参数校验失败'),
    404: errorResponse('域名未找到或未注册'),
    502: errorResponse('WHOIS 查询失败'),
  },
})

export function registerWhoisRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { domain, forceUpdate } = c.req.valid('query')
    const data = await getWhois(domain, forceUpdate)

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
          `DNSSEC: ${value.isDnssec ? '已签名' : '未签名'}`,
          `注册时间: ${value.created || '未知'}`,
          value.durationText && `注册时长: ${value.durationText}`,
          `更新时间: ${value.updated || '未知'}`,
          `过期时间: ${value.expires || '未知'}`,
        ]
          .filter(Boolean)
          .join('\n'),
    })
  })
}
