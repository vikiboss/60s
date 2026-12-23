import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import answerData from '../data/answer.json' with { type: 'json' }
import awesomeJsData from '../data/awesome-js.json' with { type: 'json' }
import dadJokeData from '../data/dad-joke.json' with { type: 'json' }
import fabingData from '../data/fabing.json' with { type: 'json' }
import duanziData from '../data/duanzi.json' with { type: 'json' }
import hitokotoData from '../data/hitokoto.json' with { type: 'json' }
import luckData from '../data/luck.json' with { type: 'json' }
import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchText } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const IndexQuerySchema = z.object({
  index: z.coerce.number().int().min(0).optional().openapi({ description: '从 0 开始的条目索引，不传则随机返回' }),
})

const TextItemSchema = z.object({
  index: z.number().int(),
  text: z.string(),
})

const AnswerSchema = z
  .object({
    id: z.string(),
    answer: z.string(),
    answerEn: z.string(),
  })
  .openapi('Answer')

const LuckSchema = z
  .object({
    index: z.number().int(),
    title: z.string(),
    rank: z.number().int(),
    tip: z.string(),
  })
  .openapi('Luck')

const QuestionSchema = z
  .object({
    id: z.number().int(),
    question: z.string(),
    code: z.string().optional(),
    options: z.array(z.string()),
    answer: z.string(),
    explanation: z.string(),
  })
  .openapi('AwesomeJsQuestion')

const jsonResponse = (dataSchema: z.ZodType, description: string) => ({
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

function pickByIndex<T>(items: T[], index: number | undefined, label: string): { index: number; item: T } {
  if (index === undefined) {
    const randomIndex = Math.floor(Math.random() * items.length)
    return { index: randomIndex, item: items[randomIndex] }
  }

  if (index >= items.length) {
    throw new HTTPException(404, { message: `未找到索引为 ${index} 的${label}` })
  }

  return { index, item: items[index] }
}

const answerRoute = createRoute({
  method: 'get',
  path: '/fun/answer',
  summary: '答案之书',
  request: {
    query: z.object({
      id: z.string().optional().openapi({ description: '答案 ID，不传则随机返回' }),
    }),
  },
  responses: {
    200: jsonResponse(AnswerSchema, '答案'),
    404: errorResponse('未找到对应答案'),
  },
})

const hitokotoRoute = createRoute({
  method: 'get',
  path: '/fun/hitokoto',
  summary: '一言',
  request: { query: IndexQuerySchema },
  responses: {
    200: jsonResponse(TextItemSchema, '随机或指定一言'),
    404: errorResponse('未找到对应索引'),
  },
})

const duanziRoute = createRoute({
  method: 'get',
  path: '/fun/duanzi',
  summary: '段子',
  request: { query: IndexQuerySchema },
  responses: {
    200: jsonResponse(TextItemSchema, '随机或指定段子'),
    404: errorResponse('未找到对应索引'),
  },
})

const dadJokeRoute = createRoute({
  method: 'get',
  path: '/fun/dad-joke',
  summary: '冷笑话',
  request: { query: IndexQuerySchema },
  responses: {
    200: jsonResponse(TextItemSchema, '随机或指定冷笑话'),
    404: errorResponse('未找到对应索引'),
  },
})

const luckRoute = createRoute({
  method: 'get',
  path: '/fun/luck',
  summary: '今日运势',
  request: { query: IndexQuerySchema },
  responses: {
    200: jsonResponse(LuckSchema, '随机或指定运势'),
    404: errorResponse('未找到对应索引'),
  },
})

const awesomeJsRoute = createRoute({
  method: 'get',
  path: '/fun/awesome-js',
  summary: 'JavaScript 面试题',
  request: {
    query: z.object({
      id: z.coerce.number().int().positive().optional().openapi({ description: '题目 ID，不传则随机返回' }),
    }),
  },
  responses: {
    200: jsonResponse(QuestionSchema, '随机或指定题目'),
    404: errorResponse('未找到对应题目'),
  },
})

export const funRouter = new OpenAPIHono<V3Env>()

funRouter.openapi(answerRoute, async (c) => {
  const { id } = c.req.valid('query')
  const item = id
    ? answerData.find((entry) => entry.id === id)
    : answerData[Math.floor(Math.random() * answerData.length)]

  if (!item) throw new HTTPException(404, { message: `未找到 ID 为 ${id} 的答案` })

  const data = { id: item.id, answer: item.answer, answerEn: item.answer_en }

  return respondJson(c, data, {
    text: (value) => value.answer,
    markdown: (value) => `# 答案之书\n\n## ${value.answer}\n\n> ${value.answerEn}\n\n---\n\n*#${value.id}*`,
  })
})

funRouter.openapi(hitokotoRoute, async (c) => {
  const { index } = c.req.valid('query')
  const picked = pickByIndex(hitokotoData, index, '一言')
  const data = { index: picked.index, text: picked.item }

  return respondJson(c, data, {
    text: (value) => value.text,
    markdown: (value) => `# 一言\n\n> ${value.text}\n\n---\n\n*第 ${value.index + 1} 条*`,
  })
})

funRouter.openapi(duanziRoute, async (c) => {
  const { index } = c.req.valid('query')
  const picked = pickByIndex(duanziData, index, '段子')
  const data = { index: picked.index, text: picked.item }

  return respondJson(c, data, {
    text: (value) => value.text,
    markdown: (value) => `# 段子\n\n${value.text}\n\n---\n\n*第 ${value.index + 1} 条*`,
  })
})

funRouter.openapi(dadJokeRoute, async (c) => {
  const { index } = c.req.valid('query')
  const picked = pickByIndex(dadJokeData, index, '冷笑话')
  const data = { index: picked.index, text: picked.item }

  return respondJson(c, data, {
    text: (value) => value.text,
    markdown: (value) => `# Dad Joke\n\n${value.text}\n\n---\n\n*#${value.index + 1}*`,
  })
})

funRouter.openapi(luckRoute, async (c) => {
  const { index } = c.req.valid('query')
  const picked = pickByIndex(luckData, index, '运势')
  const tip = picked.item.content[Math.floor(Math.random() * picked.item.content.length)]
  const data = {
    index: picked.index,
    title: picked.item['good-luck'],
    rank: picked.item.rank,
    tip,
  }

  return respondJson(c, data, {
    text: (value) => `${value.title}: ${value.tip}`,
    markdown: (value) => `# 今日运势\n\n## ${value.title}\n\n> ${value.tip}\n\n**运势等级**：${value.rank}/10`,
  })
})

funRouter.openapi(awesomeJsRoute, async (c) => {
  const { id } = c.req.valid('query')
  const item = id
    ? awesomeJsData.find((entry) => entry.id === id)
    : awesomeJsData[Math.floor(Math.random() * awesomeJsData.length)]

  if (!item) throw new HTTPException(404, { message: `未找到 ID 为 ${id} 的题目` })

  return respondJson(c, item, {
    text: (value) => {
      const code = value.code ? `\n\n代码:\n${value.code}` : ''
      const options = value.options.map((option) => option).join('\n')
      return `${value.question}${code}\n\n选项:\n${options}\n\n答案: ${value.answer}\n\n解释: ${value.explanation}`
    },
    markdown: (value) => {
      const code = value.code ? `\n\n\`\`\`javascript\n${value.code}\n\`\`\`` : ''
      const options = value.options.map((option) => `- ${option}`).join('\n')
      return `# JavaScript 面试题 #${value.id}\n\n## ${value.question}${code}\n\n### 选项\n\n${options}\n\n### 答案\n\n**${value.answer}**\n\n### 解释\n\n${value.explanation}`
    },
  })
})

const fabingRoute = createRoute({
  method: 'get',
  path: '/fun/fabing',
  summary: '发病文学',
  description: '随机或按索引获取发病文学。',
  request: {
    query: z.object({
      name: z.string().trim().optional().openapi({ description: '替换文案中的 [name]，默认“主人”' }),
      id: z.coerce.number().int().min(0).optional().openapi({ description: '条目索引，不传则随机' }),
    }),
  },
  responses: {
    200: jsonResponse(z.object({ index: z.number().int(), saying: z.string() }), '发病文学'),
    404: errorResponse('未找到对应条目'),
  },
})

const kfcRoute = createRoute({
  method: 'get',
  path: '/fun/kfc',
  summary: '疯狂星期四文案',
  description: '随机或按索引获取疯狂星期四文案。',
  request: {
    query: z.object({
      index: z.coerce.number().int().min(0).optional().openapi({ description: '条目索引，不传则随机' }),
    }),
  },
  responses: {
    200: jsonResponse(z.object({ index: z.number().int(), kfc: z.string() }), '疯狂星期四文案'),
    404: errorResponse('未找到对应条目'),
    502: errorResponse('上游服务请求失败'),
  },
})

funRouter.openapi(fabingRoute, async (c) => {
  const { name = '主人', id } = c.req.valid('query')
  const picked = pickByIndex(fabingData, id, '发病文学')
  const saying = picked.item.replaceAll('[name]', name)
  const data = { index: picked.index, saying }

  return respondJson(c, data, {
    text: (value) => value.saying,
    markdown: (value) => `# 发病文学\n\n${value.saying}\n\n---\n\n*献给: **${name}***`,
  })
})

async function fetchKfcList() {
  const urls = [
    'https://cdn.jsdmirror.com/gh/vikiboss/v50/static/v50.json',
    'https://raw.githubusercontent.com/vikiboss/v50/refs/heads/main/static/v50.json',
    'https://cdn.jsdelivr.net/gh/vikiboss/v50/static/v50.json',
    'https://v50.deno.dev/list',
  ]

  for (const url of urls) {
    try {
      const list = JSON.parse(await fetchText(url, {}, 3000))
      if (Array.isArray(list) && list.length) return list as string[]
    } catch {
      // 尝试下一个地址
    }
  }

  throw new HTTPException(502, { message: '获取疯狂星期四文案失败' })
}

funRouter.openapi(kfcRoute, async (c) => {
  const { index } = c.req.valid('query')
  const list = await withCache('fun:kfc', 24 * 60 * 60 * 1000, fetchKfcList)
  const picked = pickByIndex(list, index, '疯狂星期四文案')
  const data = { index: picked.index, kfc: picked.item }

  return respondJson(c, data, {
    text: (value) => value.kfc,
    markdown: (value) => `# 疯狂星期四文案\n\n${value.kfc}\n\n---\n\n*v50 文案第 ${value.index + 1} 条*`,
  })
})
