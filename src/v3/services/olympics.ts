import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { withCache } from '../lib/cache.ts'
import { fetchWithTimeout } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { getDefaultOlympicEvent, getOlympicEvent, OlympicEventSchema, type OlympicEvent } from './olympics-events.ts'

const BFF_BASE = 'https://bff-api.olympics.com/bff/api'
const CACHE_TTL = 5 * 60 * 1000
const TIMEOUT_MS = 8000

const MedalItemSchema = z.object({
  code: z.string(),
  name: z.string(),
  gold: z.number().int(),
  silver: z.number().int(),
  bronze: z.number().int(),
  total: z.number().int(),
  flag: z.string(),
})

export const MedalsSchema = z.object({
  event: OlympicEventSchema,
  updated: z.string(),
  updatedAt: z.number().int(),
  items: z.array(MedalItemSchema),
})

type MedalItem = z.infer<typeof MedalItemSchema>

function toCount(value: unknown): number {
  const count = Number(value)
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
}

export function normalizeMedalItems(rawData: unknown): MedalItem[] {
  if (!Array.isArray(rawData)) throw new HTTPException(502, { message: '奖牌数据格式错误' })

  const items: MedalItem[] = []
  for (const raw of rawData) {
    if (!raw || typeof raw !== 'object') continue
    const entry = raw as {
      organisation?: { code?: unknown; name?: unknown }
      golden?: unknown
      silver?: unknown
      bronze?: unknown
    }
    const code =
      String(entry.organisation?.code ?? '')
        .trim()
        .split('$')
        .pop() ?? ''
    const name = String(entry.organisation?.name ?? '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!code || !name) continue

    const gold = toCount(entry.golden)
    const silver = toCount(entry.silver)
    const bronze = toCount(entry.bronze)
    items.push({
      code,
      name,
      gold,
      silver,
      bronze,
      total: gold + silver + bronze,
      flag: `https://gstatic.olympics.com/s3/noc/oly/3x2/${encodeURIComponent(code)}.png`,
    })
  }

  if (rawData.length > 0 && items.length === 0) {
    throw new HTTPException(502, { message: '奖牌数据格式错误' })
  }

  return items.toSorted(
    (a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.name.localeCompare(b.name, 'zh-CN'),
  )
}

function extractSessionCookie(headers: Headers): string {
  const setCookies =
    typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [headers.get('set-cookie') ?? '']
  const cookie = setCookies
    .map((item) => item.split(';')[0].trim())
    .filter((item) => /^__sdw-bff=.+/.test(item))
    .at(-1)
  return cookie ?? ''
}

async function exchangeSession(): Promise<string> {
  const response = await fetchWithTimeout(
    `${BFF_BASE}/session/exchange`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Referer: 'https://www.olympics.com/',
      },
      body: JSON.stringify({ tid: 'sed' }),
      redirect: 'manual',
    },
    TIMEOUT_MS,
  )
  if (!response.ok) throw new HTTPException(502, { message: `获取赛事会话失败（${response.status}）` })
  return extractSessionCookie(response.headers)
}

async function fetchMedalItems(event: OlympicEvent): Promise<MedalItem[]> {
  const cookie = await exchangeSession()
  const response = await fetchWithTimeout(
    `${BFF_BASE}/usdm/v1/competitions/${encodeURIComponent(event.id)}/awards/noc?languageCode=ZH`,
    {
      headers: {
        Accept: 'application/json',
        Referer: `https://www.olympics.com/zh/olympic-games/${encodeURIComponent(event.id)}/medals`,
        ...(cookie ? { cookie } : {}),
      },
      redirect: 'manual',
    },
    TIMEOUT_MS,
  )

  if (response.status === 204 || response.status === 404) {
    throw new HTTPException(404, { message: `暂无赛事 ${event.id} 的奖牌数据` })
  }
  if (!response.ok) throw new HTTPException(502, { message: `获取奖牌榜失败（${response.status}）` })

  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new HTTPException(502, { message: '奖牌数据格式错误' })
  }

  return normalizeMedalItems((body as { data?: unknown } | null)?.data)
}

function resolveEvent(eventId?: string): OlympicEvent {
  const id = eventId?.trim()
  if (!id) return getDefaultOlympicEvent()

  const event = getOlympicEvent(id)
  if (!event) {
    throw new HTTPException(404, {
      message: `赛事 ID 不存在：${id}，可参考 /v3/static/olympics-events（如 milano-cortina-2026）`,
    })
  }
  return event
}

export async function getOlympicsMedals(eventId?: string, forceUpdate = false): Promise<z.infer<typeof MedalsSchema>> {
  const event = resolveEvent(eventId)

  return withCache(
    `olympics:medals:${event.id}`,
    CACHE_TTL,
    async () => {
      const items = await fetchMedalItems(event)
      const now = dayjs().tz(TZ_SHANGHAI)
      return {
        event,
        updated: now.format(DATETIME_FORMAT),
        updatedAt: now.valueOf(),
        items,
      }
    },
    forceUpdate,
  )
}
