import type { Context } from 'hono'

import type { V3Env } from '../env.ts'
import { buildErrorBody } from './response.ts'

export type RepresentationBody = string | Uint8Array<ArrayBuffer>

export interface Representation<T> {
  mediaType: string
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
      const [type, subtype] = (rawType || '').toLowerCase().split('/')

      if (!type || !subtype) return undefined

      let q = 1
      for (const param of params) {
        const [key, value] = param.trim().split('=')
        if (key === 'q') q = Number.parseFloat(value || '')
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

export async function negotiateResponse<T>(
  c: Context<V3Env>,
  data: T,
  representations: Representation<T>[],
): Promise<Response> {
  const selected = selectMediaType(
    c.req.header('accept'),
    representations.map((item) => item.mediaType),
  )

  c.header('Vary', 'Accept')

  if (!selected) {
    return c.json(
      buildErrorBody(c, {
        code: 'NOT_ACCEPTABLE',
        message: `不支持的响应类型，可选: ${representations.map((item) => item.mediaType).join(', ')}`,
      }),
      406,
    )
  }

  const representation = representations.find((item) => item.mediaType === selected)!
  const contentType =
    selected === 'application/json' || selected.startsWith('text/') ? `${selected}; charset=utf-8` : selected
  const body = await representation.render(data, c)

  return c.body(body, 200, {
    'Content-Type': contentType,
  })
}
