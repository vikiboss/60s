import type { Context } from 'hono'

import type { V3Env } from '../env.ts'
import { negotiateResponse } from './negotiate.ts'
import { withMeta } from './response.ts'

interface JsonViews<T> {
  text?: (data: T) => string
  markdown?: (data: T) => string
}

export function respondJson<T>(c: Context<V3Env>, data: T, views: JsonViews<T> = {}): Promise<Response> {
  const representations = [
    {
      mediaType: 'application/json',
      render: (data: T, ctx: Context<V3Env>) => JSON.stringify(withMeta(ctx, data), null, 2),
    },
  ]

  if (views.text) representations.push({ mediaType: 'text/plain', render: views.text })
  if (views.markdown) representations.push({ mediaType: 'text/markdown', render: views.markdown })

  return negotiateResponse(c, data, representations)
}
