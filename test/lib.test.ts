import { HTTPException } from 'hono/http-exception'
import { describe, expect, it } from 'vitest'

import { formatScore, formatTimestamp } from '../src/v3/lib/hot.ts'
import { jsonToMarkdown } from '../src/v3/lib/markdown.ts'
import { selectMediaType } from '../src/v3/lib/negotiate.ts'
import { pickById } from '../src/v3/lib/pick.ts'
import { buildErrorBody } from '../src/v3/lib/response.ts'
import { appendValidationExample, formatValidationIssue } from '../src/v3/lib/validation.ts'
import { formatIsoTime, formatIsoTimeAt, mapLocation, parseSunEvent, toFloat, toInt } from '../src/v3/lib/weather.ts'

const asIssue = (issue: object) => issue as Parameters<typeof formatValidationIssue>[0]

describe('jsonToMarkdown', () => {
  it('renders nested objects, arrays and empty values', () => {
    const output = jsonToMarkdown({
      title: 'hello',
      count: 2,
      active: true,
      empty: [],
      meta: { nested: 'ok' },
      none: null,
    })

    expect(output).toBe(
      ['title: hello', 'count: 2', 'active: true', 'empty: []', 'meta:', '  nested: ok', 'none: null'].join('\n'),
    )
  })

  it('renders arrays of objects as list items', () => {
    expect(
      jsonToMarkdown([
        { id: '1', text: 'a' },
        { id: '2', text: 'b' },
      ]),
    ).toBe('- id: 1\n  text: a\n- id: 2\n  text: b')
  })

  it('indents continuation lines and handles scalars', () => {
    expect(jsonToMarkdown({ a: 'x\ny' })).toBe('a: x\n  y')
    expect(jsonToMarkdown([])).toBe('')
    expect(jsonToMarkdown({ a: [], b: {} })).toBe('a: []\nb: {}')
    expect(jsonToMarkdown('plain')).toBe('plain')
    expect(jsonToMarkdown(null)).toBe('null')
  })
})

describe('selectMediaType', () => {
  const available = ['application/json', 'text/plain']

  it('defaults to the first available type when Accept is absent', () => {
    expect(selectMediaType(undefined, available)).toBe('application/json')
    expect(selectMediaType('', available)).toBe('application/json')
  })

  it('resolves explicit, wildcard and weighted media ranges', () => {
    expect(selectMediaType('text/plain', available)).toBe('text/plain')
    expect(selectMediaType('text/*', available)).toBe('text/plain')
    expect(selectMediaType('*/*', available)).toBe('application/json')
    expect(selectMediaType('application/json;q=0.5, text/plain;q=0.9', available)).toBe('text/plain')
    expect(selectMediaType('text/plain;q=0, application/json;q=0.8', available)).toBe('application/json')
  })

  it('returns undefined when nothing is acceptable', () => {
    expect(selectMediaType('image/png', available)).toBeUndefined()
    expect(selectMediaType('application/json', [])).toBeUndefined()
  })
})

describe('validation helpers', () => {
  it('formats common Zod issues', () => {
    expect(formatValidationIssue(asIssue({ code: 'invalid_type', expected: 'string', path: ['query'] }))).toBe(
      '缺少必填参数 query',
    )
    expect(
      formatValidationIssue(asIssue({ code: 'invalid_type', expected: 'number', path: ['limit'], input: 'x' })),
    ).toBe('参数 limit 必须是数字')
    expect(
      formatValidationIssue(asIssue({ code: 'invalid_type', expected: 'string', path: ['query'], input: null })),
    ).toBe('参数 query 不能为空')
    expect(formatValidationIssue(asIssue({ code: 'too_small', origin: 'string', minimum: 1, path: ['query'] }))).toBe(
      '参数 query 不能为空',
    )
    expect(formatValidationIssue(asIssue({ code: 'too_small', origin: 'string', minimum: 3, path: ['query'] }))).toBe(
      '参数 query 至少需要 3 个字符',
    )
    expect(formatValidationIssue(asIssue({ code: 'too_big', origin: 'string', maximum: 5, path: ['query'] }))).toBe(
      '参数 query 不能超过 5 个字符',
    )
    expect(formatValidationIssue(asIssue({ code: 'too_small', origin: 'array', minimum: 1, path: ['items'] }))).toBe(
      '参数 items 至少需要 1 项',
    )
    expect(formatValidationIssue(asIssue({ code: 'too_big', origin: 'number', maximum: 50, path: ['limit'] }))).toBe(
      '参数 limit 不能大于 50',
    )
    expect(formatValidationIssue(asIssue({ code: 'invalid_value', expected: 'stringbool', path: ['clean'] }))).toBe(
      '参数 clean 只能是 true/false 或 1/0',
    )
    expect(formatValidationIssue(asIssue({ code: 'invalid_value', path: ['mode'], values: ['a', 'b'] }))).toBe(
      '参数 mode 只能是 a、b 之一',
    )
    expect(formatValidationIssue(asIssue({ code: 'invalid_format', format: 'date', path: ['date'] }))).toBe(
      '参数 date 不是有效日期，格式应为 YYYY-MM-DD',
    )
    expect(formatValidationIssue(asIssue({ code: 'not_multiple_of', divisor: 5, path: ['size'] }))).toBe(
      '参数 size 必须是 5 的倍数',
    )
    expect(formatValidationIssue(asIssue({ code: 'unrecognized_keys', keys: ['foo', 'bar'], path: [] }))).toBe(
      '不支持的参数：foo、bar',
    )
    expect(formatValidationIssue(asIssue({ code: 'custom', path: ['x'], message: '自定义错误' }))).toBe('自定义错误')
    expect(formatValidationIssue(asIssue({ code: 'custom', path: ['x'] }))).toBe('参数 x 填写不正确')
  })

  it('appends human-readable examples', () => {
    const issue = { code: 'too_small', path: ['query'] }

    expect(appendValidationExample('参数 query 不能为空', issue, '/v3/lyric')).toBe(
      '参数 query 不能为空，例如：query=晴天',
    )
    expect(appendValidationExample('参数 query 不能为空', issue)).toBe('参数 query 不能为空，例如：query=西游记')
    expect(appendValidationExample('参数 location 不能为空', { code: 'too_small', path: ['location'] })).toBe(
      '参数 location 不能为空，例如：location=北京',
    )
    expect(
      appendValidationExample('参数 mode 只能是 a、b 之一', {
        code: 'invalid_value',
        path: ['mode'],
        values: ['a', 'b'],
        expected: 'literal',
      }),
    ).toBe('参数 mode 只能是 a、b 之一，例如：mode=a')
    expect(appendValidationExample('参数 format 不正确', { code: 'too_small', path: ['format'] })).toBe(
      '参数 format 不正确，例如：format=json',
    )
    expect(appendValidationExample('参数 unknown 不正确', { code: 'too_small', path: ['unknown'] })).toBe(
      '参数 unknown 不正确',
    )
    expect(appendValidationExample('参数 query 不能为空，例如：query=晴', issue)).toBe(
      '参数 query 不能为空，例如：query=晴',
    )
  })
})

describe('weather helpers', () => {
  it('parses numbers with stable fallbacks', () => {
    expect(toInt('42')).toBe(42)
    expect(toInt('42.9')).toBe(42)
    expect(toInt(undefined)).toBe(0)
    expect(toInt('abc')).toBe(0)
    expect(toFloat('1.5')).toBe(1.5)
    expect(toFloat(null)).toBe(0)
    expect(toFloat('abc')).toBe(0)
  })

  it('formats compact upstream timestamps in Shanghai time', () => {
    expect(formatIsoTime('20261225120000')).toBe('2026-12-25 12:00:00')
    expect(formatIsoTimeAt('20261225120000')).toBe(1798171200000)
    expect(formatIsoTime('')).toBe('')
    expect(formatIsoTimeAt('invalid')).toBe(0)
  })

  it('builds sunrise and sunset timestamp pairs', () => {
    expect(parseSunEvent('20261225', '07:12', '17:34')).toEqual({
      sunrise: '2026-12-25 07:12:00',
      sunriseAt: 1798153920000,
      sunriseText: '07:12',
      sunset: '2026-12-25 17:34:00',
      sunsetAt: 1798191240000,
      sunsetText: '17:34',
    })
  })

  it('strips administrative suffixes when mapping locations', () => {
    expect(
      mapLocation('朝阳', {
        province: '辽宁省',
        city: '朝阳市',
        county: '双塔区',
        code: '1',
      }),
    ).toEqual({
      name: '辽宁朝阳双塔区',
      province: '辽宁省',
      city: '朝阳市',
      county: '双塔区',
    })
    expect(
      mapLocation('北京', {
        province: '北京市',
        city: '北京市',
        county: '',
        code: '2',
      }),
    ).toEqual({
      name: '北京',
      province: '北京市',
      city: '北京市',
      county: '',
    })
  })
})

describe('formatting and selection helpers', () => {
  it('formats timestamps and scores', () => {
    expect(formatTimestamp(1798171200000)).toBe('2026-12-25 12:00:00')
    expect(formatTimestamp(0)).toBe('')
    expect(formatScore(9999)).toBe('9999')
    expect(formatScore(10000)).toBe('1w')
    expect(formatScore(123456)).toBe('12.35w')
  })

  it('picks a deterministic item by id and rejects invalid ids', () => {
    expect(pickById(['a', 'b', 'c'], '1', '项目')).toEqual({ id: '1', item: 'b' })
    expect(pickById(['a', 'b', 'c'], undefined, '项目')).toEqual({
      id: expect.stringMatching(/^[0-2]$/),
      item: expect.stringMatching(/^[abc]$/),
    })

    for (const id of ['3', '-1', 'abc']) {
      let error: unknown
      try {
        pickById(['a', 'b', 'c'], id, '项目')
      } catch (caught) {
        error = caught
      }
      expect(error).toBeInstanceOf(HTTPException)
      expect((error as HTTPException).status).toBe(404)
      expect((error as HTTPException).message).toBe(`未找到 ID 为 ${id} 的项目`)
    }
  })

  it('builds the error envelope', () => {
    expect(buildErrorBody({ code: 'NOT_FOUND', message: '接口不存在' })).toEqual({
      error: { code: 'NOT_FOUND', message: '接口不存在' },
    })
  })
})
