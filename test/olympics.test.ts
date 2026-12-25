import { HTTPException } from 'hono/http-exception'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

import { getDefaultOlympicEvent, getOlympicEvents, olympicEvents } from '../src/v3/services/olympics-events.ts'
import { getOlympicsMedals, normalizeMedalItems } from '../src/v3/services/olympics.ts'

let fetchMock: Mock<typeof fetch>

function award(code: string, name: string, golden: number, silver: number, bronze: number) {
  return {
    organisation: { code, name },
    golden,
    silver,
    bronze,
    total: golden + silver + bronze,
  }
}

function flagUrl(code: string) {
  return `https://gstatic.olympics.com/s3/noc/oly/3x2/${code}.png`
}

function exchangeResponse() {
  const headers = new Headers()
  headers.append('set-cookie', '__sdw-bff=; Max-Age=0; Path=/')
  headers.append('set-cookie', '__sdw-bff=test-cookie; Path=/; HttpOnly')
  return new Response(null, { status: 200, headers })
}

function awardsResponse(data: unknown[], status = 200) {
  return new Response(JSON.stringify({ data }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

async function expectHttpError(promise: Promise<unknown>, status: number, message: string | RegExp) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  )
  expect(error).toBeInstanceOf(HTTPException)
  const httpError = error as HTTPException
  expect(httpError.status).toBe(status)
  if (typeof message === 'string') expect(httpError.message).toBe(message)
  else expect(httpError.message).toMatch(message)
}

function expectSyncHttpError(run: () => unknown, status: number, message: string) {
  try {
    run()
    expect.unreachable('expected HTTPException')
  } catch (error) {
    expect(error).toBeInstanceOf(HTTPException)
    const httpError = error as HTTPException
    expect(httpError.status).toBe(status)
    expect(httpError.message).toBe(message)
  }
}

beforeEach(() => {
  fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('olympic events', () => {
  it('returns sorted minimal Olympic Games without Youth Olympics', () => {
    const events = getOlympicEvents()

    expect(events).toBe(olympicEvents)
    expect(events.length).toBeGreaterThan(0)
    expect(events.some((event) => event.id === 'dakar-2026')).toBe(false)
    expect(events.every((event) => Object.keys(event).sort().join(',') === 'id,name,season,year')).toBe(true)
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length)
    expect(events.find((event) => event.id === 'milano-cortina-2026')).toEqual({
      id: 'milano-cortina-2026',
      name: '2026年米兰科尔蒂纳冬奥会',
      year: '2026',
      season: 'winter',
    })

    const years = events.map((event) => Number(event.year))
    expect(years).toEqual(years.toSorted((a, b) => b - a))
  })

  it('selects the latest Olympic event not later than the given year', () => {
    expect(getDefaultOlympicEvent(2024).id).toBe('paris-2024')
    expect(getDefaultOlympicEvent(2025).id).toBe('paris-2024')
    expect(getDefaultOlympicEvent(2026).id).toBe('milano-cortina-2026')
    expect(getDefaultOlympicEvent(2027).id).toBe('milano-cortina-2026')
    expect(getDefaultOlympicEvent(2028).id).toBe('los-angeles-2028')
    expect(getDefaultOlympicEvent(2035).id).toBe('utah-2034')
  })
})

describe('normalizeMedalItems', () => {
  it('normalizes codes, computes totals and sorts by gold then silver then bronze', () => {
    const items = normalizeMedalItems([
      award('NOC$NED', '荷兰', 10, 7, 3),
      award('NOC$ITA', '意大利', 10, 6, 14),
      award('NOC$NOR', ' 挪威 ', 18, 12, 11),
      award('NOC$USA', '美国', 10, 7, 5),
    ])

    expect(items).toEqual([
      { code: 'NOR', name: '挪威', gold: 18, silver: 12, bronze: 11, total: 41, flag: flagUrl('NOR') },
      { code: 'USA', name: '美国', gold: 10, silver: 7, bronze: 5, total: 22, flag: flagUrl('USA') },
      { code: 'NED', name: '荷兰', gold: 10, silver: 7, bronze: 3, total: 20, flag: flagUrl('NED') },
      { code: 'ITA', name: '意大利', gold: 10, silver: 6, bronze: 14, total: 30, flag: flagUrl('ITA') },
    ])
  })

  it('falls back to name ordering, defaults invalid counts to zero and skips malformed rows', () => {
    const items = normalizeMedalItems([
      award('NOC$B', 'B国', 1, 2, 3),
      award('NOC$A', 'A国', 1, 2, 3),
      award('NOC$Z', '  ', 5, 5, 5),
      { organisation: { code: 'NOC$C', name: 'C国' }, golden: '2', silver: -1, bronze: null },
      null,
    ])

    expect(items).toEqual([
      { code: 'C', name: 'C国', gold: 2, silver: 0, bronze: 0, total: 2, flag: flagUrl('C') },
      { code: 'A', name: 'A国', gold: 1, silver: 2, bronze: 3, total: 6, flag: flagUrl('A') },
      { code: 'B', name: 'B国', gold: 1, silver: 2, bronze: 3, total: 6, flag: flagUrl('B') },
    ])
  })

  it('handles empty arrays and rejects invalid payloads', () => {
    expect(normalizeMedalItems([])).toEqual([])
    expectSyncHttpError(() => normalizeMedalItems(null), 502, '奖牌数据格式错误')
    expectSyncHttpError(() => normalizeMedalItems([{ organisation: {} }]), 502, '奖牌数据格式错误')
  })
})

describe('getOlympicsMedals', () => {
  it('fetches a single event slug, caches the result and refreshes with forceUpdate', async () => {
    fetchMock
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(awardsResponse([award('NOC$NED', '荷兰', 10, 7, 3), award('NOC$NOR', '挪威', 18, 12, 11)]))

    const first = await getOlympicsMedals('paris-2024')

    expect(first.event).toEqual({
      id: 'paris-2024',
      name: '2024年巴黎奥运会',
      year: '2024',
      season: 'summer',
    })
    expect(first.items).toEqual([
      { code: 'NOR', name: '挪威', gold: 18, silver: 12, bronze: 11, total: 41, flag: flagUrl('NOR') },
      { code: 'NED', name: '荷兰', gold: 10, silver: 7, bronze: 3, total: 20, flag: flagUrl('NED') },
    ])
    expect(first.updated).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    expect(Math.abs(Date.now() - first.updatedAt)).toBeLessThan(5000)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [exchangeUrl, exchangeInit] = fetchMock.mock.calls[0]
    expect(String(exchangeUrl)).toContain('/bff/api/session/exchange')
    expect(exchangeInit?.method).toBe('POST')
    expect(exchangeInit?.body).toBe(JSON.stringify({ tid: 'sed' }))

    const [awardsUrl, awardsInit] = fetchMock.mock.calls[1]
    expect(String(awardsUrl)).toContain('/bff/api/usdm/v1/competitions/paris-2024/awards/noc?languageCode=ZH')
    expect(awardsInit?.headers).toMatchObject({
      cookie: '__sdw-bff=test-cookie',
      Referer: 'https://www.olympics.com/zh/olympic-games/paris-2024/medals',
    })

    expect(await getOlympicsMedals('paris-2024')).toEqual(first)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    fetchMock
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(awardsResponse([award('NOC$USA', '美国', 40, 44, 42)]))
    const refreshed = await getOlympicsMedals('paris-2024', true)
    expect(refreshed.items).toEqual([
      { code: 'USA', name: '美国', gold: 40, silver: 44, bronze: 42, total: 126, flag: flagUrl('USA') },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('defaults to the latest event for the current year', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-25T08:00:00Z'))
    fetchMock
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(awardsResponse([award('NOC$NOR', '挪威', 18, 12, 11)]))

    const data = await getOlympicsMedals()

    expect(data.event.id).toBe('milano-cortina-2026')
    expect(data.updated).toBe('2026-12-25 16:00:00')
    expect(data.updatedAt).toBe(Date.parse('2026-12-25T08:00:00Z'))
    expect(String(fetchMock.mock.calls[1][0])).toContain('/competitions/milano-cortina-2026/awards/noc')
  })

  it('returns an empty list for events without medal data', async () => {
    fetchMock.mockResolvedValueOnce(exchangeResponse()).mockResolvedValueOnce(awardsResponse([]))

    const data = await getOlympicsMedals('los-angeles-2028')

    expect(data.event.id).toBe('los-angeles-2028')
    expect(data.items).toEqual([])
  })

  it('rejects unknown event ids without calling upstream', async () => {
    await expectHttpError(getOlympicsMedals('unknown-2099'), 404, /赛事 ID 不存在/)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('maps upstream failures to 404 or 502', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
    await expectHttpError(getOlympicsMedals('beijing-2022'), 502, '获取赛事会话失败（500）')

    fetchMock.mockResolvedValueOnce(exchangeResponse()).mockResolvedValueOnce(new Response(null, { status: 403 }))
    await expectHttpError(getOlympicsMedals('tokyo-2020'), 502, '获取奖牌榜失败（403）')

    fetchMock.mockResolvedValueOnce(exchangeResponse()).mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expectHttpError(getOlympicsMedals('london-2012'), 404, '暂无赛事 london-2012 的奖牌数据')

    fetchMock.mockRejectedValueOnce(new Error('network down'))
    await expectHttpError(getOlympicsMedals('rome-1960'), 502, '上游服务请求失败')
  })

  it('maps malformed award payloads to 502', async () => {
    fetchMock
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(new Response('not json', { status: 200, headers: { 'content-type': 'application/json' } }))
    await expectHttpError(getOlympicsMedals('sydney-2000'), 502, '奖牌数据格式错误')

    fetchMock
      .mockResolvedValueOnce(exchangeResponse())
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: null }), { status: 200 }))
    await expectHttpError(getOlympicsMedals('athens-2004'), 502, '奖牌数据格式错误')
  })
})
