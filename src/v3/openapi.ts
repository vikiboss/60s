import pkg from '../../package.json' with { type: 'json' }

export const openApiConfig = {
  openapi: '3.0.0' as const,
  info: {
    title: '60s API',
    version: pkg.version,
    description: '60s API v3，使用 Accept 请求头进行内容协商。',
  },
  servers: [{ url: '/v3' }],
}
