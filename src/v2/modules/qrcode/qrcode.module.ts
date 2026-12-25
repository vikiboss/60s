import { Buffer } from 'node:buffer'
import { Common } from '../../common.ts'
import qrcode, { type Params } from 'yaqrcode'

import type { ApiHandler } from '../../core/context.ts'

class ServiceQRCode {
  handle(): ApiHandler {
    return async (ctx) => {
      const text = await ctx.value('text')

      if (!text) {
        return ctx.requireArguments('text')
      }

      const size = await ctx.value('size')
      const level = await ctx.value('level')
      const type = await ctx.value('type')

      const dataURI = qrcode(text, {
        size: size ? Number.parseInt(size) : 256,
        errorCorrectLevel: (level || 'M').toUpperCase() as 'L' | 'M' | 'Q' | 'H',
        typeNumber: type ? (Number.parseInt(type) as Params['typeNumber']) : undefined,
      })

      const rawBase64 = dataURI.split(',')[1] || ''

      const encoding = ctx.rawEncoding

      if (encoding === 'text' || encoding === 'markdown' || encoding === 'json') {
        return ctx.send({
          text: () => rawBase64,
          markdown: () =>
            `# 📱 二维码生成\n\n**内容**: ${text}\n\n**尺寸**: ${size || 256}px\n\n**纠错级别**: ${(level || 'M').toUpperCase()}\n\n![QR Code](${dataURI})`,
          json: () =>
            Common.buildJson({
              mime_type: 'image/gif',
              text: text,
              base64: rawBase64,
              data_uri: dataURI,
            }),
        })
      }

      return new Response(new Uint8Array(Buffer.from(rawBase64, 'base64')), {
        headers: { 'Content-Type': 'image/gif' },
      })
    }
  }
}

export const serviceQRCode = new ServiceQRCode()
