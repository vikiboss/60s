import { z } from '@hono/zod-openapi'
import qrcode, { type Params } from 'yaqrcode'

export const QrDataSchema = z.object({
  mimeType: z.string(),
  text: z.string(),
  size: z.number().int(),
  level: z.enum(['L', 'M', 'Q', 'H']),
  version: z.number().int().nullable(),
  base64: z.string(),
  dataUri: z.string(),
})

export function generateQrcode(text: string, size: number, level: string, version?: number) {
  const normalizedLevel = level.toUpperCase() as 'L' | 'M' | 'Q' | 'H'
  const dataUri = qrcode(text, {
    size,
    errorCorrectLevel: normalizedLevel,
    typeNumber: version as Params['typeNumber'] | undefined,
  })
  const base64 = dataUri.split(',')[1] || ''
  const mimeType = dataUri.match(/^data:([^;]+)/)?.[1] ?? 'image/gif'

  return {
    mimeType,
    text,
    size,
    level: normalizedLevel,
    version: version ?? null,
    base64,
    dataUri,
  }
}
