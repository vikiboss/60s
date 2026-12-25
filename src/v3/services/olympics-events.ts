import { z } from '@hono/zod-openapi'

import events from '../data/olympics/events.json' with { type: 'json' }
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const OlympicEventSchema = z.object({
  id: z.string(),
  name: z.string(),
  year: z.string(),
  season: z.enum(['winter', 'summer']),
})

export type OlympicEvent = z.infer<typeof OlympicEventSchema>

export const OLYMPIC_SEASON_LABELS = {
  winter: '冬季',
  summer: '夏季',
} as const

export const olympicEvents: OlympicEvent[] = events
  .filter((event) => event.season === 'Winter' || event.season === 'Summer')
  .map((event) => ({
    id: event.slug,
    name: event.title,
    year: event.year,
    season: event.season === 'Winter' ? ('winter' as const) : ('summer' as const),
  }))
  .toSorted((a, b) => Number(b.year) - Number(a.year))

export function getOlympicEvents() {
  return olympicEvents
}

export function getOlympicEvent(eventId: string) {
  return olympicEvents.find((event) => event.id === eventId)
}

export function getDefaultOlympicEvent(nowYear = dayjs().tz(TZ_SHANGHAI).year()): OlympicEvent {
  return olympicEvents.find((event) => Number(event.year) <= nowYear) ?? olympicEvents[olympicEvents.length - 1]
}
