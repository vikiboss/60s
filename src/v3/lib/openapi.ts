import { type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

import pkg from '../../../package.json' with { type: 'json' }

export const openApiConfig = {
  openapi: '3.0.0' as const,
  info: {
    title: '60s API',
    version: pkg.version,
    description: '60s API v3，使用 Accept 请求头或 format 查询参数进行内容协商。',
  },
  servers: [{ url: '/v3' }],
  tags: [
    { name: '新闻资讯', description: '每日新闻、AI 资讯、IT 资讯与历史事件。' },
    { name: '热搜榜单', description: '各大平台实时热搜与热门榜单。' },
    { name: '生活服务', description: '天气、能源价格、汇率、每日壁纸与体育赛事。' },
    { name: '实用工具', description: '查询、翻译、解析与生成工具。' },
    { name: '趣味内容', description: '随机语录、段子、游戏与娱乐内容。' },
  ],
}

export const formatParameter = {
  name: 'format',
  in: 'query',
  required: false,
  description: '响应格式，优先于 Accept 请求头；除特殊说明外，支持 json、text、markdown，默认 json',
  schema: { type: 'string' },
}

export const successResponse = (dataSchema: z.ZodType, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: z.object({ data: dataSchema, meta: MetaSchema }),
    },
    'text/plain': { schema: z.string() },
    'text/markdown': { schema: z.string() },
  },
})

export const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
})

export function buildOpenApiDocument(app: OpenAPIHono<V3Env>) {
  const document = app.getOpenAPIDocument(openApiConfig)
  for (const [path, pathItem] of Object.entries(document.paths)) {
    if (path.endsWith('/rss')) continue
    for (const operation of Object.values(pathItem ?? {})) {
      if (!operation || typeof operation !== 'object') continue
      const record = operation as { parameters?: Array<{ name?: string; in?: string }> }
      if (!('responses' in operation)) continue
      const parameters = record.parameters ?? []
      if (!parameters.some((param) => param.name === 'format' && param.in === 'query')) {
        record.parameters = [...parameters, formatParameter]
      }
    }
  }
  return document
}
