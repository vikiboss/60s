import { z } from '@hono/zod-openapi'

import events from '../data/olympics/events.json' with { type: 'json' }

export const OlympicEventSchema = z.object({
  id: z.string(),
  year: z.string(),
  name: z.string(),
  season: z.enum(['winter', 'summer']),
  seasonLabel: z.string(),
  logo: z.string(),
  url: z.string(),
})

export const olympicEvents = events
  .filter((event) => event.season === 'Winter' || event.season === 'Summer')
  .map((event) => ({
    id: event.slug,
    year: event.year,
    name: event.title,
    season: event.season === 'Winter' ? ('winter' as const) : ('summer' as const),
    seasonLabel: event.season === 'Winter' ? '冬季' : '夏季',
    logo: event.imageurl,
    url: event.url,
  }))

export function getOlympicEvents() {
  return olympicEvents
}
