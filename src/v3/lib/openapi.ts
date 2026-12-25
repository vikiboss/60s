import { type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { ErrorSchema } from '../schemas/error.ts'

import pkg from '../../../package.json' with { type: 'json' }

export const openApiConfig = {
  openapi: '3.0.0' as const,
  info: {
    title: '60s API',
    version: pkg.version,
    description: `60s API v3，使用 Accept 请求头或 format 查询参数进行内容协商。

参数命名约定：
- 搜索/查询词统一使用 query，例如 /v3/baike?query=西游记、/v3/lyric?query=晴天。
- 地点统一使用 location，例如 /v3/weather?location=北京、/v3/fuel-price?location=北京；可用 city、province 消歧。
- 必填参数必须显式传入，不预设默认值（例如 location 不默认北京）。
- 实体标识使用 id；领域专用标识使用语义化名称，如 url、domain、ip、qq、event、base。
- 文本内容输入使用 text，例如 /v3/fanyi?text=hello、/v3/qrcode?text=hello。
- 榜单/分类变体使用独立子路径，例如 /v3/it-rank/day、/v3/baidu/tv、/v3/douban/movie、/v3/hacker-news/top；日期使用 date，返回条数使用 limit。
- 布尔开关注明语义即可：all、clean、forceUpdate。`,
  },
  servers: [{ url: '/v3' }],
  tags: [
    { name: '新闻资讯', description: '每日新闻、AI 资讯、IT 资讯与历史事件。' },
    { name: '热搜榜单', description: '各大平台实时热搜与热门榜单。' },
    { name: '生活服务', description: '天气、能源价格、汇率、每日壁纸与体育赛事。' },
    { name: '实用工具', description: '查询、翻译、解析与生成工具。' },
    { name: '趣味内容', description: '随机语录、段子、游戏与娱乐内容。' },
    { name: '静态数据', description: '辅助静态接口，提供其他接口依赖的基础列表数据，不包含实时业务内容。' },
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
      schema: dataSchema,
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
