import { Buffer } from 'node:buffer'

import { describe, expect, it } from 'vitest'

import { generateQrcode } from '../src/v3/services/qrcode.ts'

describe('generateQrcode', () => {
  it('returns a single base64 GIF without duplicated data URI', () => {
    const result = generateQrcode('hello', 64, 'm')

    expect(Object.keys(result).sort()).toEqual(['base64', 'level', 'mimeType', 'size', 'text', 'version'])
    expect(result).toMatchObject({
      mimeType: 'image/gif',
      text: 'hello',
      size: 64,
      level: 'M',
      version: null,
    })
    expect(result.base64.startsWith('data:')).toBe(false)
    expect(result.base64).not.toContain(',')

    const bytes = Buffer.from(result.base64, 'base64')
    expect(bytes.subarray(0, 6).toString()).toMatch(/^GIF8[79]a$/)
    expect(bytes.readUInt16LE(6)).toBe(64)
    expect(bytes.readUInt16LE(8)).toBe(64)
  })

  it('normalizes level, preserves version and produces deterministic output', () => {
    const first = generateQrcode('https://60s.viki.moe', 128, 'h', 4)
    const second = generateQrcode('https://60s.viki.moe', 128, 'H', 4)

    expect(first).toEqual(second)
    expect(first).toMatchObject({ level: 'H', version: 4, mimeType: 'image/gif' })
    expect(first.base64).not.toBe('')
  })
})
