import type { z } from '@hono/zod-openapi'

const TYPE_LABELS: Record<string, string> = {
  string: '文本',
  number: '数字',
  int: '整数',
  boolean: 'true 或 false',
  array: '列表',
  object: '对象',
  bigint: '整数',
  date: '日期',
}

const PARAM_EXAMPLES: Record<string, string> = {
  query: '西游记',
  location: '北京',
  city: '北京',
  province: '辽宁',
  base: 'CNY',
  text: 'hello',
  date: '2026-12-25',
  limit: '10',
  forceUpdate: 'true',
  all: 'true',
  clean: 'true',
  id: '1',
  type: 'hot',
  period: 'week',
  days: '7',
  size: '40',
  level: 'M',
  version: '5',
  qq: '10001',
  url: 'https://example.com',
  domain: 'example.com',
  ip: '8.8.8.8',
  event: 'milano-cortina-2026',
  name: '主人',
  from: 'auto',
  to: 'zh-CHS',
  format: 'json',
}

const ROUTE_PARAM_EXAMPLES: Record<string, Record<string, string>> = {
  '/v3/lyric': { query: '晴天' },
  '/v3/douban': { type: 'movie' },
  '/v3/hacker-news': { type: 'top' },
  '/v3/qrcode': { size: '256' },
}

interface ValidationIssueLike {
  code: string
  path?: readonly PropertyKey[]
  expected?: string
  values?: readonly unknown[]
}

function resolveParamExample(param: string, issue: ValidationIssueLike, pathname?: string) {
  const routeExample = pathname ? ROUTE_PARAM_EXAMPLES[pathname]?.[param] : undefined
  if (routeExample !== undefined) return `${param}=${routeExample}`

  const example = PARAM_EXAMPLES[param]
  if (example !== undefined) return `${param}=${example}`

  if (issue.code === 'invalid_value' && issue.expected !== 'stringbool' && issue.values?.length) {
    return `${param}=${issue.values[0]}`
  }

  return undefined
}

export function appendValidationExample(message: string, issue: ValidationIssueLike, pathname?: string): string {
  const param = issue.path?.at(-1)
  if (param === undefined || message.includes('例如')) return message

  const example = resolveParamExample(String(param), issue, pathname)
  return example ? `${message}，例如：${example}` : message
}

export function formatValidationIssue(issue: z.core.$ZodRawIssue): string {
  const path = issue.path?.map(String).join('.') ?? ''
  const label = path ? `参数 ${path} ` : '请求参数'

  switch (issue.code) {
    case 'invalid_type': {
      if (issue.input === undefined) return path ? `缺少必填参数 ${path}` : '缺少必填参数'
      if (issue.input === null) return `${label}不能为空`
      const expected = TYPE_LABELS[issue.expected] ?? '正确的类型'
      return `${label}必须是${expected}`
    }
    case 'too_small':
      if (issue.origin === 'string') {
        return issue.minimum === 1 ? `${label}不能为空` : `${label}至少需要 ${issue.minimum} 个字符`
      }
      if (issue.origin === 'array' || issue.origin === 'set') return `${label}至少需要 ${issue.minimum} 项`
      return `${label}不能小于 ${issue.minimum}`
    case 'too_big':
      if (issue.origin === 'string') return `${label}不能超过 ${issue.maximum} 个字符`
      if (issue.origin === 'array' || issue.origin === 'set') return `${label}最多只能有 ${issue.maximum} 项`
      return `${label}不能大于 ${issue.maximum}`
    case 'invalid_value':
      if (issue.expected === 'stringbool') return `${label}只能是 true/false 或 1/0`
      return `${label}只能是 ${issue.values.map((value) => String(value)).join('、')} 之一`
    case 'invalid_format':
      if (issue.format === 'date') return `${label}不是有效日期，格式应为 YYYY-MM-DD`
      return `${label}格式不正确`
    case 'invalid_union':
      return `${label}格式不正确`
    case 'not_multiple_of':
      return `${label}必须是 ${issue.divisor} 的倍数`
    case 'unrecognized_keys':
      return `不支持的参数：${issue.keys.join('、')}`
    case 'custom':
      return issue.message || `${label}填写不正确`
    default:
      return `${label}填写不正确`
  }
}
