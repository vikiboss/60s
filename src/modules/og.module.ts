import { load } from 'cheerio'
import { Buffer } from 'node:buffer'
import { Common } from '../common.ts'

import type { RouterMiddleware } from '@oak/oak'

/** 最多读取多少字节（OG 标签都在 <head> 中，无需下载整页） */
const MAX_HTML_BYTES = 30 * 1024
/** 请求与重定向总超时 */
const FETCH_TIMEOUT_MS = 8_000
/** 最多跟随的重定向次数，防止无限跳转 */
const MAX_REDIRECTS = 5

class ServiceOG {
  handle(): RouterMiddleware<'/og'> {
    return async (ctx) => {
      const url = await Common.getParam('url', ctx.request, true)

      if (!url) {
        return Common.requireArguments('url', ctx.response)
      }

      try {
        const data = await this.#fetch(url)

        switch (ctx.state.encoding) {
          case 'text':
            ctx.response.body = `标题: ${data.title}\n描述: ${data.description}`
            break

          case 'markdown':
            ctx.response.body = `# 🔗 Open Graph 信息\n\n## [${data.title || '无标题'}](${url})\n\n${data.description ? `> ${data.description}\n\n` : ''}${data.image ? `![预览图](${data.image})` : '*无预览图*'}`
            break

          case 'json':
          default:
            ctx.response.body = Common.buildJson(data)
            break
        }
      } catch (e: any) {
        console.error(e)
        ctx.response.status = 400
        ctx.response.body = Common.buildJson(null, 500, `OG 信息解析失败: ${e.message || e}`)
      }
    }
  }

  async #fetch(url: string) {
    const link = !/^https?:\/\//i.test(url) ? `https://${url}` : url
    let target: URL

    try {
      target = new URL(link)
    } catch {
      throw new Error('无效的 URL')
    }

    const response = await this.#fetchWithSafeRedirects(target)
    const type = response.headers.get('content-type') || ''
    const isHTML = ['text/html', 'application/xhtml+xml'].some((e) => type.includes(e))

    if (!isHTML) {
      throw new Error('目标 URL 不是一个 HTML 页面，无法解析 OG 信息')
    }

    const html = await this.#readHead(response)
    const $ = load(html)

    // 同时匹配 property / name，不再依赖属性顺序、引号类型或其它属性的存在
    const metaContent = (keys: string[]) => {
      const selectors = keys.flatMap((key) => [
        `meta[property="${key}" i]`, // og: 标签，忽略大小写
        `meta[name="${key}" i]`, // 部分站点将 og: 标签写在 name 上
      ])

      for (const element of $(selectors.join(', ')).toArray()) {
        const content = $(element).attr('content')
        if (content) return content.trim()
      }
      return ''
    }

    const title = metaContent(['og:title']) || $('title').first().text().trim()
    const description = metaContent(['og:description', 'description'])
    const rawImage = metaContent(['og:image', 'og:image:url', 'twitter:image'])

    let image = ''
    if (rawImage) {
      try {
        const absolute = new URL(rawImage, response.url)
        if (absolute.protocol === 'http:' || absolute.protocol === 'https:') image = absolute.href
      } catch {
        // 忽略无效的 image URL
      }
    }

    return { title, image, description }
  }

  /**
   * 跟随重定向，但每一个跳转目标都必须通过校验，避免通过 redirect 绕过 SSRF 检查。
   */
  async #fetchWithSafeRedirects(url: URL, redirects = 0): Promise<Response> {
    if (redirects > MAX_REDIRECTS) throw new Error('重定向次数过多')

    this.#assertPublicUrl(url)

    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { 'User-Agent': Common.chromeUA },
    })

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      if (!location) throw new Error('重定向缺少 Location 头')
      return this.#fetchWithSafeRedirects(new URL(location, url), redirects + 1)
    }

    return response
  }

  /** 拒绝非 http(s) 及私网 / 保留地址（SSRF 防护） */
  #assertPublicUrl(url: URL) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('不支持的 URL 协议')
    }

    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()

    if (
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      throw new Error('不允许访问本地地址')
    }

    if (this.#isPrivateIp(hostname)) throw new Error('不允许访问私有网络地址')
  }

  #isPrivateIp(hostname: string) {
    if (hostname.includes(':')) {
      // IPv6：fe80::/10（链路本地）、fc00::/7（唯一本地）、::1（回环）及 ::ffff:x.x.x.x 映射的 IPv4
      const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(hostname)
      if (mapped) return this.#isPrivateIp(mapped[1])

      const firstGroup = parseInt(hostname.split(':')[0] || '0', 16)
      return hostname === '::1' || (firstGroup & 0xfe00) === 0xfc00 || (firstGroup & 0xffc0) === 0xfe80
    }

    const parts = hostname.split('.').map(Number)
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false

    const [a, b] = parts
    return (
      a === 0 || // 0.0.0.0/8
      a === 10 || // 10.0.0.0/8
      a === 127 || // 127.0.0.0/8
      a >= 224 || // 组播及保留地址（含 240.0.0.0/4、255.255.255.255）
      (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
      (a === 169 && b === 254) || // 169.254.0.0/16 链路本地（含云元数据服务）
      (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
      (a === 192 && b === 0) || // 192.0.0.0/24
      (a === 192 && b === 168) || // 192.168.0.0/16
      (a === 198 && (b === 18 || b === 19)) // 198.18.0.0/15 基准测试
    )
  }

  /** 只读取 head 部分并限制大小，按响应头 / <meta charset> 探测到的编码解码 */
  async #readHead(response: Response) {
    const reader = response.body?.getReader()
    if (!reader) return response.text()

    const chunks: Uint8Array[] = []
    let length = 0
    let done = false

    try {
      while (!done && length < MAX_HTML_BYTES) {
        const result = await reader.read()
        done = result.done
        if (result.value) {
          chunks.push(result.value)
          length += result.value.length
        }
      }

      if (!done) await reader.cancel()
    } finally {
      reader.releaseLock()
    }

    const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))
    const contentType = response.headers.get('content-type') || ''
    const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1]
    const fromMeta = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(bytes.subarray(0, 4096).toString('latin1'))?.[1]

    const hasBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
    let encoding = (fromHeader || fromMeta || 'utf-8').toLowerCase()

    if (encoding === 'iso-8859-1' || encoding === 'latin1') {
      // 浏览器将 ISO-8859-1 当作 Windows-1252 处理
      encoding = 'windows-1252'
    }

    try {
      // 保留 BOM 以让 TextDecoder 识别 UTF-16 字节序
      return new TextDecoder(encoding).decode(bytes)
    } catch {
      return new TextDecoder('utf-8').decode(bytes)
    }
  }

  decodeHtmlEntities(text: string): string {
    const entities: Record<string, string> = {
      '&nbsp;': ' ',
      '&amp;': '&',
      '&lt;': '<',
      '&gt;': '>',
      '&quot;': '"',
      '&#39;': "'",
      '&apos;': "'",
      '&cent;': '¢',
      '&pound;': '£',
      '&yen;': '¥',
      '&euro;': '€',
      '&copy;': '©',
      '&reg;': '®',
      '&sol;': '/',
      '&quest;': '?',
      '&equals;': '=',
      '&num;': '#',
      '&percnt;': '%',
      '&plus;': '+',
      '&colon;': ':',
      '&semi;': ';',
    }

    return text.replace(/&[a-z0-9]+;|&#[0-9]+;|&#x[0-9a-f]+;/gi, (match) => {
      // Named entities
      if (entities[match.toLowerCase()]) {
        return entities[match.toLowerCase()]
      }

      // Decimal numeric entities (&#123;)
      if (match.startsWith('&#') && !match.startsWith('&#x')) {
        const code = parseInt(match.slice(2, -1), 10)
        return Number.isNaN(code) ? match : String.fromCodePoint(code)
      }

      // Hexadecimal numeric entities (&#x7B;)
      if (match.startsWith('&#x')) {
        const code = parseInt(match.slice(3, -1), 16)
        return Number.isNaN(code) ? match : String.fromCodePoint(code)
      }

      return match
    })
  }
}

export const serviceOG = new ServiceOG()
