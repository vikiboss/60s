import { z } from '@hono/zod-openapi'

import { initLangs, langMap } from '../lib/fanyi.ts'

export const LangSchema = z.object({
  code: z.string(),
  label: z.string(),
  alphabet: z.string(),
})

export async function getFanyiLangs() {
  await initLangs()
  return [...langMap.values()].toSorted((a, b) => (a.alphabet || '').localeCompare(b.alphabet || ''))
}
