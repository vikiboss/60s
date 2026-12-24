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
}

export const formatParameter = {
  name: 'format',
  in: 'query',
  required: false,
  description: '响应格式，优先于 Accept 请求头，可选 json、text、markdown',
  schema: { type: 'string', enum: ['json', 'text', 'markdown'] },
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
