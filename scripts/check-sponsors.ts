import { readFile } from 'node:fs/promises'
import { analyzePlacement, boundary, placementLimits, slideMs, slotMs, type Booking } from '../src/sponsor-schedule.ts'

const path = process.argv[2]
if (!path) throw new Error('用法：pnpm sponsors:check <sponsors.json>')
const data = JSON.parse(await readFile(path, 'utf8'))
if (data?.version !== 1 || !Array.isArray(data.sponsors)) throw new Error('赞助名单格式错误')

const groups = new Map<keyof typeof placementLimits, Booking[]>([
  ['pinned', []],
  ['banner', []],
])
for (const [i, item] of data.sponsors.entries()) {
  const start = boundary(item?.start)
  const end = boundary(item?.end, true)
  const group = groups.get(item?.type)
  const id = (typeof item?.id === 'string' && item.id.trim()) || item?.url
  if (
    !item ||
    (!group && item.type !== 'text') ||
    !(start < end) ||
    typeof item.name !== 'string' ||
    !item.name.trim() ||
    typeof item.url !== 'string' ||
    !item.url.trim() ||
    (group && (typeof item.image !== 'string' || !item.image.trim()))
  ) {
    console.error('无效排期或缺少字段，第 ' + (i + 1) + ' 条')
    process.exitCode = 1
    continue
  }
  group?.push({ id, start, end })
}

const shanghai = (ms: number) => new Date(ms + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ')
for (const [type, bookings] of groups) {
  if (!bookings.length) continue
  const { totals, conflicts } = analyzePlacement(bookings, type)
  console.log(type, '按排期时长加权，同时在投上限', placementLimits[type], '家')
  console.table(
    [...totals].map(([id, t]) => ({
      id,
      平均理论份额: ((100 * t.shareMs) / t.duration).toFixed(1) + '%',
      同时在投峰值: t.peak,
      最长首轮等待秒数: ((t.peak - 1) * (slotMs + slideMs)) / 1000,
    })),
  )
  for (const { start, end, ids } of conflicts) {
    process.exitCode = 1
    console.error('超出上限（上海时间）', shanghai(start), '至', shanghai(end), ids.join(', '))
  }
}
