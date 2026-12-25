import { HTTPException } from 'hono/http-exception'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

import { getOgInfo, parseOgHtml } from '../src/v3/services/og.ts'

let fetchMock: Mock<typeof fetch>
let hostCounter = 0

function uniqueUrl(path = 'page') {
  hostCounter += 1
  return `https://og-test-${Date.now()}-${hostCounter}.example/${path}`
}

function htmlResponse(html: string, init: ResponseInit = {}, url?: string) {
  const response = new Response(html, {
    status: 200,
    ...init,
    headers: { 'content-type': 'text/html; charset=utf-8', ...init.headers },
  })
  if (url) Object.defineProperty(response, 'url', { value: url })
  return response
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

beforeEach(() => {
  fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('parseOgHtml', () => {
  it('prefers og fields over document order and decodes entities', () => {
    const info = parseOgHtml(
      `
        <meta name="description" content="普通描述">
        <meta property="og:description" content="A &amp; B">
        <meta name="twitter:title" content="Twitter 标题">
        <meta property="og:title" content="OG 标题">
        <meta property="twitter:image" content="https://twitter.example/a.jpg">
        <meta property="og:image" content="cover.png">
      `,
      'https://example.com/posts/1',
    )

    expect(info).toEqual({
      title: 'OG 标题',
      cover: 'https://example.com/posts/cover.png',
      description: 'A & B',
    })
  })

  it('falls back across twitter, title, description and image links', () => {
    const info = parseOgHtml(
      `
        <meta name="twitter:title" content="Twitter 标题">
        <meta name="description" content="普通描述">
        <meta name="twitter:image:src" content="//cdn.example.com/cover.png">
        <title>  Web\n Title  </title>
      `,
      'https://example.com',
    )

    expect(info).toEqual({
      title: 'Twitter 标题',
      cover: 'https://cdn.example.com/cover.png',
      description: '普通描述',
    })
  })

  it('normalizes whitespace, skips empty content and uses title fallback', () => {
    const info = parseOgHtml(
      `
        <title>  Hello\n   World  </title>
        <meta property="og:title" content="  ">
        <meta name="description" content="   ">
        <meta property="og:description" content="  第一行\n   第二行  ">
        <link rel="image_src" href="  //cdn.example.com/fallback.png  ">
      `,
      'https://example.com',
    )

    expect(info).toEqual({
      title: 'Hello World',
      cover: 'https://cdn.example.com/fallback.png',
      description: '第一行 第二行',
    })
  })

  it('skips invalid cover values and falls back to later candidates', () => {
    const withFallback = parseOgHtml(
      `
        <meta property="og:image" content="data:image/png;base64,abc">
        <meta name="twitter:image" content="https://cdn.example.com/cover.png">
      `,
      'https://example.com',
    )
    expect(withFallback.cover).toBe('https://cdn.example.com/cover.png')

    const withoutFallback = parseOgHtml(
      `
        <meta property="og:title" content="标题">
        <meta property="og:image" content="javascript:alert(1)">
      `,
      'https://example.com',
    )
    expect(withoutFallback.cover).toBe('')
  })
})

describe('getOgInfo', () => {
  it('normalizes scheme and hash, then parses the fetched html', async () => {
    const finalUrl = uniqueUrl('post')
    const targetUrl = `${finalUrl}#comments`
    fetchMock.mockResolvedValueOnce(
      htmlResponse(
        `
          <meta property="og:title" content="  Hello   World  ">
          <meta name="og:description" content="A &amp; B">
          <meta property="og:image" content="images/cover.png">
        `,
        {},
        finalUrl,
      ),
    )

    const data = await getOgInfo(targetUrl.replace(/^https:\/\//, ''))

    expect(data).toEqual({
      title: 'Hello World',
      cover: new URL('/images/cover.png', finalUrl).href,
      description: 'A & B',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [requestUrl, init] = fetchMock.mock.calls[0]
    expect((requestUrl as URL).href).toBe(finalUrl)
    expect(init?.redirect).toBe('manual')
    expect(init?.headers).toMatchObject({ Accept: expect.stringContaining('text/html') })
  })

  it.each([
    ['ftp://example.com', '不支持的 URL 协议'],
    ['javascript:alert(1)', '不支持的 URL 协议'],
    ['file:///etc/passwd', '不支持的 URL 协议'],
    ['data:text/html,hi', '不支持的 URL 协议'],
    ['http://', '无效的 URL'],
    ['   ', '无效的 URL'],
  ])('rejects invalid url %s', async (url, message) => {
    await expectHttpError(getOgInfo(url), 400, message)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['http://localhost:4399/private', '不允许访问本地地址'],
    ['http://service.local/', '不允许访问本地地址'],
    ['http://metadata.internal/', '不允许访问本地地址'],
    ['http://127.0.0.1/admin', '不允许访问私有网络地址'],
    ['http://10.0.0.1/', '不允许访问私有网络地址'],
    ['http://172.20.0.1/', '不允许访问私有网络地址'],
    ['http://192.168.1.1/', '不允许访问私有网络地址'],
    ['http://169.254.169.254/latest/meta-data', '不允许访问私有网络地址'],
    ['http://[::1]/', '不允许访问私有网络地址'],
    ['http://[::ffff:127.0.0.1]/', '不允许访问私有网络地址'],
    ['http://[fc00::1]/', '不允许访问私有网络地址'],
  ])('blocks non-public address %s', async (url, message) => {
    await expectHttpError(getOgInfo(url), 400, message)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects non-html responses', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
    )

    await expectHttpError(getOgInfo(uniqueUrl('json')), 400, /不是一个 HTML 页面/)
  })

  it('maps fetch failures and non-ok responses to 502', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'))
    await expectHttpError(getOgInfo(uniqueUrl('network-error')), 502, '目标网页请求失败')

    fetchMock.mockResolvedValueOnce(new Response('missing', { status: 404, headers: { 'content-type': 'text/html' } }))
    await expectHttpError(getOgInfo(uniqueUrl('missing')), 502, '目标网页请求失败（404）')
  })

  it('maps body read failures to 502', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error('stream failed'))
      },
    })
    fetchMock.mockResolvedValueOnce(
      new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }),
    )

    await expectHttpError(getOgInfo(uniqueUrl('stream-error')), 502, '目标网页读取失败')
  })

  it('follows safe redirects and resolves covers against the final url', async () => {
    const startUrl = uniqueUrl('start')
    const finalUrl = new URL('/posts/final', startUrl).href
    fetchMock.mockImplementation(async (input) => {
      const requestUrl = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url
      if (requestUrl === startUrl) {
        return new Response(null, { status: 302, headers: { location: '/posts/final' } })
      }
      if (requestUrl === finalUrl) {
        return htmlResponse('<meta property="og:image" content="cover.png">', {}, finalUrl)
      }
      throw new Error(`unexpected request: ${requestUrl}`)
    })

    const data = await getOgInfo(startUrl)

    expect(data.cover).toBe(new URL('/posts/cover.png', startUrl).href)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('validates redirect targets against private addresses', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } }),
    )

    await expectHttpError(getOgInfo(uniqueUrl('redirect-private')), 400, '不允许访问私有网络地址')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects redirects without a valid location', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 301 }))
    await expectHttpError(getOgInfo(uniqueUrl('redirect-no-location')), 400, '重定向缺少 Location 头')

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'http://[invalid' } }))
    await expectHttpError(getOgInfo(uniqueUrl('redirect-bad-location')), 400, '重定向地址无效')
  })

  it('rejects redirect loops', async () => {
    const loopUrl = uniqueUrl('redirect-loop')
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: loopUrl } }))

    await expectHttpError(getOgInfo(loopUrl), 400, '重定向循环')
  })

  it('rejects excessive redirect chains', async () => {
    let hop = 0
    fetchMock.mockImplementation(async () => {
      hop += 1
      return new Response(null, { status: 302, headers: { location: `/hop-${hop}` } })
    })

    await expectHttpError(getOgInfo(uniqueUrl('redirect-limit')), 400, '重定向次数过多')
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('decodes charset from header, meta tag and bom', async () => {
    const latin1 = (html: string) => Uint8Array.from(html, (char) => char.charCodeAt(0))

    fetchMock.mockResolvedValueOnce(
      new Response(latin1('<meta property="og:title" content="Caf\xe9">'), {
        status: 200,
        headers: { 'content-type': 'text/html; charset=iso-8859-1' },
      }),
    )
    expect((await getOgInfo(uniqueUrl('header-charset'))).title).toBe('Café')

    fetchMock.mockResolvedValueOnce(
      new Response(latin1('<meta charset="iso-8859-1"><meta property="og:title" content="na\xefve">'), {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    )
    expect((await getOgInfo(uniqueUrl('meta-charset'))).title).toBe('naïve')

    const bomHtml = '<meta property="og:title" content="中文标题">'
    const bomBody = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(bomHtml)])
    fetchMock.mockResolvedValueOnce(
      new Response(bomBody, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=iso-8859-1' },
      }),
    )
    expect((await getOgInfo(uniqueUrl('bom'))).title).toBe('中文标题')
  })

  it('falls back to utf-8 for unknown charsets', async () => {
    const html = '<meta property="og:title" content="中文标题">'
    fetchMock.mockResolvedValueOnce(
      new Response(new TextEncoder().encode(html), {
        status: 200,
        headers: { 'content-type': 'text/html; charset=not-a-real-encoding' },
      }),
    )

    expect((await getOgInfo(uniqueUrl('unknown-charset'))).title).toBe('中文标题')
  })

  it('reads only the head of large html documents', async () => {
    const early = '<meta property="og:title" content="Near top">'
    const late = '<meta property="og:title" content="Too late">'
    const filler = 'x'.repeat(40 * 1024)

    fetchMock.mockResolvedValueOnce(htmlResponse(`${early}<!--${filler}-->`))
    expect((await getOgInfo(uniqueUrl('large-early'))).title).toBe('Near top')

    fetchMock.mockResolvedValueOnce(htmlResponse(`<!--${filler}-->${late}`))
    expect((await getOgInfo(uniqueUrl('large-late'))).title).toBe('')
  })

  it('caches results across equivalent urls and refreshes with forceUpdate', async () => {
    const url = uniqueUrl('cached')
    fetchMock
      .mockResolvedValueOnce(htmlResponse('<meta property="og:title" content="第一版">'))
      .mockResolvedValueOnce(htmlResponse('<meta property="og:title" content="第二版">'))

    const first = await getOgInfo(`${url}#a`)
    const second = await getOgInfo(`${url}#b`)

    expect(second).toEqual(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const refreshed = await getOgInfo(url, true)
    expect(refreshed.title).toBe('第二版')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
