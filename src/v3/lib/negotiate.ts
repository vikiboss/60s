import type { Context } from 'hono'

import type { V3Env } from '../env.ts'
import { buildErrorBody } from './response.ts'

export type RepresentationBody = string | Uint8Array<ArrayBuffer> | Response

export interface Representation<T> {
  mediaType: string
  formats?: string[]
  render: (data: T, c: Context<V3Env>) => RepresentationBody | Promise<RepresentationBody>
}

interface MediaRange {
  type: string
  subtype: string
  q: number
  index: number
}

function parseAccept(header: string): MediaRange[] {
  return header
    .split(',')
    .map((part, index): MediaRange | undefined => {
      const [rawType, ...params] = part.trim().split(';')
      const [type, subtype] = (rawType || '').trim().toLowerCase().split('/')

      if (!type || !subtype) return undefined

      let q = 1
      for (const param of params) {
        const [key, value] = param.trim().split('=')
        if (key.toLowerCase() === 'q') q = Number.parseFloat(value || '')
      }

      return { type, subtype, q: Number.isFinite(q) ? q : 0, index }
    })
    .filter((item): item is MediaRange => !!item)
}

function matchSpecificity(range: MediaRange, mediaType: string): number {
  const [type, subtype] = mediaType.toLowerCase().split('/')

  if (range.type === type && range.subtype === subtype) return 2
  if (range.type === type && range.subtype === '*') return 1
  if (range.type === '*' && range.subtype === '*') return 0
  return -1
}

export function selectMediaType(acceptHeader: string | undefined, available: string[]): string | undefined {
  if (!acceptHeader?.trim()) return available[0]
  if (available.length === 0) return undefined

  const ranges = parseAccept(acceptHeader)

  if (ranges.length === 0) return undefined

  let best: { mediaType: string; q: number; specificity: number; index: number } | undefined

  for (const mediaType of available) {
    let match: { q: number; specificity: number; index: number } | undefined

    for (const range of ranges) {
      const specificity = matchSpecificity(range, mediaType)
      if (specificity < 0) continue

      if (
        !match ||
        specificity > match.specificity ||
        (specificity === match.specificity && (range.q > match.q || (range.q === match.q && range.index < match.index)))
      ) {
        match = { q: range.q, specificity, index: range.index }
      }
    }

    if (!match || match.q <= 0) continue

    if (
      !best ||
      match.q > best.q ||
      (match.q === best.q && match.specificity > best.specificity) ||
      (match.q === best.q && match.specificity === best.specificity && match.index < best.index)
    ) {
      best = { mediaType, ...match }
    }
  }

  return best?.mediaType
}

const FORMAT_MEDIA_TYPES: Record<string, string> = {
  json: 'application/json',
  text: 'text/plain',
  txt: 'text/plain',
  markdown: 'text/markdown',
  md: 'text/markdown',
}

const MEDIA_TYPE_FORMATS: Record<string, string> = {
  'application/json': 'json',
  'text/plain': 'text',
  'text/markdown': 'markdown',
}

function getRepresentationFormats<T>(representation: Representation<T>) {
  return representation.formats?.length
    ? representation.formats
    : [MEDIA_TYPE_FORMATS[representation.mediaType] ?? representation.mediaType]
}

export async function negotiateResponse<T>(
  c: Context<V3Env>,
  data: T,
  representations: Representation<T>[],
): Promise<Response> {
  const available = [...new Set(representations.map((item) => item.mediaType))]
  const formats = [...new Set(representations.flatMap((item) => getRepresentationFormats(item)))]
  const format = c.req.query('format')?.trim().toLowerCase()
  let selected: Representation<T> | undefined

  if (format) {
    selected = representations.find((item) =>
      getRepresentationFormats(item).some((alias) => alias.toLowerCase() === format),
    )
    if (!selected) {
      const mediaType = FORMAT_MEDIA_TYPES[format] ?? (available.includes(format) ? format : undefined)
      if (!mediaType) {
        return c.json(
          buildErrorBody({
            code: 'VALIDATION_ERROR',
            message: `不支持的 format 参数：${format}，可选：${formats.join('、')}，例如：format=${formats[0]}`,
          }),
          400,
        )
      }
      selected = representations.find((item) => item.mediaType === mediaType)
      if (!selected) {
        return c.json(
          buildErrorBody({
            code: 'NOT_ACCEPTABLE',
            message: `当前接口不支持该响应格式，可选: ${formats.join(', ')}`,
          }),
          406,
        )
      }
    }
  } else {
    const mediaType = selectMediaType(c.req.header('accept'), available)
    if (!mediaType) {
      return c.json(
        buildErrorBody({
          code: 'NOT_ACCEPTABLE',
          message: `不支持的响应类型，可选: ${formats.join(', ')}`,
        }),
        406,
      )
    }
    selected = representations.find((item) => item.mediaType === mediaType)!
  }

  c.header('Vary', 'Accept')

  const body = await selected.render(data, c)
  if (body instanceof Response) return body

  const contentType =
    selected.mediaType === 'application/json' || selected.mediaType.startsWith('text/')
      ? `${selected.mediaType}; charset=utf-8`
      : selected.mediaType
  return c.body(body, 200, {
    'Content-Type': contentType,
  })
}
