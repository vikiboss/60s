import pkg from '../../package.json' with { type: 'json' }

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
