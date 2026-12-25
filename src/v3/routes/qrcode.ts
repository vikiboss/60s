import { Buffer } from 'node:buffer'

import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { jsonToMarkdown } from '../lib/markdown.ts'
import { negotiateResponse } from '../lib/negotiate.ts'
import { errorResponse } from '../lib/openapi.ts'
import { generateQrcode, QrDataSchema } from '../services/qrcode.ts'

const QrQuerySchema = z.object({
  text: z.string().min(1).openapi({ description: '二维码内容' }),
  size: z.coerce
    .number()
    .int()
    .min(32)
    .max(1024)
    .default(256)
    .openapi({ description: '尺寸（像素），32-1024，默认 256' }),
  level: z
    .string()
    .regex(/^[LMQHlmqh]$/, '纠错级别需为 L/M/Q/H')
    .default('M')
    .openapi({ description: '纠错级别：L/M/Q/H，默认 M' }),
  version: z.coerce.number().int().min(1).max(40).optional().openapi({ description: '二维码版本号（1-40），可选' }),
})

const route = createRoute({
  method: 'get',
  path: '/qrcode',
  tags: ['实用工具'],
  summary: '二维码生成',
  description:
    '将文本生成二维码，默认直接返回 GIF 图片；通过 Accept 请求头或 format 参数选择 GIF、JSON、纯文本或 Markdown。',
  request: { query: QrQuerySchema },
  responses: {
    200: {
      description: '二维码生成结果',
      content: {
        'application/json': {
          schema: QrDataSchema,
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
        'image/gif': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
    400: errorResponse('参数校验失败'),
    406: errorResponse('不支持的响应类型'),
  },
})

export function registerQrcodeRoute(app: OpenAPIHono<V3Env>) {
  app.openapi(route, async (c) => {
    const { text, size, level, version } = c.req.valid('query')
    const data = generateQrcode(text, size, level, version)

    return negotiateResponse(c, data, [
      {
        mediaType: 'image/gif',
        formats: ['gif', 'image'],
        render: (value) => new Uint8Array(Buffer.from(value.base64, 'base64')),
      },
      {
        mediaType: 'application/json',
        render: (value) => JSON.stringify(value, null, 2),
      },
      { mediaType: 'text/plain', render: (value) => value.base64 },
      {
        mediaType: 'text/markdown',
        render: jsonToMarkdown,
      },
    ])
  })
}
