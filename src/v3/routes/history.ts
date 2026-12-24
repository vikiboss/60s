import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'

import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const CACHE_TTL = 6 * 60 * 60 * 1000

const HistoryItemSchema = z.object({
  title: z.string(),
  year: z.string(),
  type: z.string(),
  description: z.string(),
  link: z.string(),
})

const HistorySchema = z.object({
  date: z.string(),
  month: z.number().int(),
  day: z.number().int(),
  items: z.array(HistoryItemSchema),
})

const successResponse = (dataSchema: z.ZodType, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: z.object({ data: dataSchema, meta: MetaSchema }),
    },
    'text/plain': { schema: z.string() },
    'text/markdown': { schema: z.string() },
  },
})

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
})

const route = createRoute({
  method: 'get',
  path: '/today-in-history',
  summary: '历史上的今天',
  description: '获取指定日期历史上发生的事件。',
  request: {
    query: CacheQuerySchema.extend({
      date: z.iso.date().optional().openapi({ description: '日期（YYYY-MM-DD），默认今天' }),
    }),
  },
  responses: {
    200: successResponse(HistorySchema, '历史上的今天'),
    502: errorResponse('上游服务请求失败'),
  },
})

function cleanText(text: string): string {
  return String(text ?? '')
    .replace(/<.*?>/g, '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
}

export const historyRouter = new OpenAPIHono<V3Env>()

historyRouter.openapi(route, async (c) => {
  const { date, forceUpdate } = c.req.valid('query')
  const now = dayjs(date ? `${date}T00:00:00+08:00` : undefined).tz(TZ_SHANGHAI)
  const month = now.format('MM')
  const todayField = now.format('MMDD')

  const monthEvents = await withCache(
    `history:month:${month}`,
    CACHE_TTL,
    () => fetchJson<any>(`https://baike.baidu.com/cms/home/eventsOnHistory/${month}.json`),
    forceUpdate,
  )
  const todayEvents: any[] = monthEvents?.[month]?.[todayField] ?? []

  const items = todayEvents
    .map((event) => {
      let description = cleanText(event.desc)
      if (description && !description.endsWith('.') && !description.endsWith('。')) description += '...'

      return {
        title: cleanText(event.title),
        year: String(event.year ?? ''),
        type: String(event.type ?? 'event'),
        description,
        link: String(event.link ?? ''),
      }
    })
    .toSorted((a, b) => Number(a.year) - Number(b.year))

  const data = { date: now.format('YYYY-MM-DD'), month: now.month() + 1, day: now.date(), items }

  return respondJson(c, data, {
    text: (value) =>
      `历史上的今天（${value.date}）\n\n${value.items
        .map((item, index) => `${index + 1}. ${item.title}（${item.year} 年）`)
        .join('\n')}`,
    markdown: (value) =>
      `# 历史上的今天（${value.date}）\n\n${value.items
        .map(
          (item, index) =>
            `### ${index + 1}. [${item.title}](${item.link}) \`${item.year} 年\`\n\n${item.description}\n\n---\n`,
        )
        .join('\n')}`,
  })
})
