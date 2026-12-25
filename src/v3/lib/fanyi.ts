import langData from '../data/fanyi-langs.json' with { type: 'json' }
import { USER_AGENT } from './fetch.ts'

export interface LangItem {
  code: string
  label: string
  alphabet: string
}

export const langMap = new Map<string, LangItem>()
let langPromise: Promise<void> | null = null

export async function initLangs() {
  if (langMap.size > 0) return
  if (!langPromise) {
    langPromise = (async () => {
      try {
        const response = await fetch('https://api-overmind.youdao.com/openapi/get/luna/dict/luna-front/prod/langType', {
          signal: AbortSignal.timeout(5000),
          headers: { 'User-Agent': USER_AGENT },
        })
        if (!response.ok) throw new Error(`langType ${response.status}`)
        const { data = {} }: any = await response.json()
        const langs = [
          ...(data?.value?.textTranslate?.common || []),
          ...(data?.value?.textTranslate?.specify || []),
        ] as LangItem[]
        for (const lang of langs) {
          if (lang?.code) langMap.set(lang.code, lang)
        }
      } catch {
        // 回退到内置语言列表
      }

      if (langMap.size === 0) {
        const fallback = [
          ...((langData as any).data?.value?.textTranslate?.common || []),
          ...((langData as any).data?.value?.textTranslate?.specify || []),
        ] as LangItem[]
        for (const lang of fallback) {
          if (lang?.code) langMap.set(lang.code, lang)
        }
      }
    })()
  }
  await langPromise
}
