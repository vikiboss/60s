import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from './time.ts'

export const HOT_CACHE_TTL = 10 * 60 * 1000

export function formatTimestamp(ts: number): string {
  return ts ? dayjs(ts).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : ''
}

export function formatScore(score: number): string {
  return score >= 10000 ? `${Math.round(score / 100) / 100}w` : String(score)
}
