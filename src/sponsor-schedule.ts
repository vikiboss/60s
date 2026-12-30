export const slotMs = 3000
export const slideMs = 250
export const placementLimits = { pinned: 1, banner: 3 } as const

// Also embedded in the homepage module. Keep this function self-contained.
export function boundary(value: unknown, end = false): number {
  if (typeof value !== 'string') return NaN
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(value)
  if (!match) return NaN
  const [, date, time, zone] = match
  const day = Date.parse(date + 'T00:00:00Z')
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return NaN
  if (!time) return day - 8 * 3600000 + (end ? 86400000 : 0)
  return Date.parse(date + 'T' + time + (zone || '+08:00'))
}

export interface Booking {
  id: string
  start: number
  end: number
}

// Split at every start/end. One sponsor holds at most one share per placement.
export function analyzePlacement(bookings: Booking[], type: keyof typeof placementLimits) {
  const times = [...new Set(bookings.flatMap(({ start, end }) => [start, end]))].sort((a, b) => a - b)
  const totals = new Map<string, { duration: number; shareMs: number; peak: number }>()
  const conflicts: { start: number; end: number; ids: string[] }[] = []
  for (let i = 1; i < times.length; i++) {
    const start = times[i - 1]
    const end = times[i]
    const ids = new Set(bookings.filter((b) => b.start <= start && start < b.end).map((b) => b.id))
    if (ids.size > placementLimits[type]) conflicts.push({ start, end, ids: [...ids] })
    for (const id of ids) {
      const total = totals.get(id) ?? { duration: 0, shareMs: 0, peak: 0 }
      total.duration += end - start
      total.shareMs += (end - start) / ids.size
      total.peak = Math.max(total.peak, ids.size)
      totals.set(id, total)
    }
  }
  return { totals, conflicts }
}
