import { z } from '@hono/zod-openapi'
import qrcode, { type Params } from 'yaqrcode'

export const QrDataSchema = z.object({
  mimeType: z.literal('image/gif'),
  text: z.string(),
  size: z.number().int(),
  level: z.enum(['L', 'M', 'Q', 'H']),
  version: z.number().int().nullable(),
  base64: z.string().openapi({ description: 'GIF 图片 base64 数据，不含 data URI 前缀' }),
})

export function generateQrcode(text: string, size: number, level: string, version?: number) {
  const normalizedLevel = level.toUpperCase() as 'L' | 'M' | 'Q' | 'H'
  const dataUri = qrcode(text, {
    size,
    errorCorrectLevel: normalizedLevel,
    typeNumber: version as Params['typeNumber'] | undefined,
  })

  return {
    mimeType: 'image/gif' as const,
    text,
    size,
    level: normalizedLevel,
    version: version ?? null,
    base64: dataUri.slice(dataUri.indexOf(',') + 1),
  }
}
