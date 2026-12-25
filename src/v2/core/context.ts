import type { Context, Handler } from 'hono'

import { Common } from '../common.ts'
import type { AppEnv } from './env.ts'
import { getIp } from './ip.ts'
import { handleGlobalError } from '../middlewares/handle-global-error.ts'
import { htmlResponse, jsonResponse, redirectResponse, textResponse } from './response.ts'

export interface EncodingViews {
  json: () => unknown
  text?: () => string
  markdown?: () => string
  html?: () => string
}

export class ApiContext {
  readonly c: Context<AppEnv>
  #bodyPromise?: Promise<unknown>

  constructor(c: Context<AppEnv>) {
    this.c = c
  }

  get rawEncoding(): string | undefined {
    return this.c.get('encoding')
  }

  get encoding(): string {
    return this.rawEncoding ?? 'json'
  }

  get url(): URL {
    return new URL(this.c.req.url)
  }

  get headers(): Headers {
    return this.c.req.raw.headers
  }

  get method(): string {
    return this.c.req.method
  }

  get ip(): string {
    return getIp(this.c)
  }

  query(name: string): string | null {
    return this.url.searchParams.get(name)
  }

  hasQuery(name: string): boolean {
    return this.url.searchParams.has(name)
  }

  param(name: string): string | undefined {
    return this.c.req.param(name)
  }

  header(name: string): string | null {
    return this.headers.get(name)
  }

  async #jsonBody(): Promise<Record<string, any> | undefined> {
    this.#bodyPromise ??= this.c.req.json().catch(() => undefined)

    const body = await this.#bodyPromise
    return body && typeof body === 'object' ? (body as Record<string, any>) : undefined
  }

  /** 读取 query 参数；parseBody 为 true 时 query 为空则回退到 JSON body 同名字段 */
  async value(name: string, parseBody = false): Promise<string> {
    const queryValue = this.query(name) ?? ''
    if (queryValue || !parseBody) return queryValue

    const body = await this.#jsonBody()
    const value = body?.[name]

    return value === undefined || value === null ? '' : String(value)
  }

  json(data: Parameters<typeof Common.buildJson>[0], status = 200, message?: string): Response {
    return jsonResponse(Common.buildJson(data, status, message), status)
  }

  rawJson(body: unknown, status = 200, headers?: Record<string, string>): Response {
    return jsonResponse(body, status, headers)
  }

  text(body: string, status = 200, headers?: Record<string, string>): Response {
    return textResponse(body, status, headers)
  }

  html(body: string, status = 200): Response {
    return htmlResponse(body, status)
  }

  redirect(location: string, status = 302): Response {
    return redirectResponse(location, status)
  }

  requireArguments(name: string | string[]): Response {
    const args = Array.isArray(name) ? name : [name]

    return this.json(null, 400, `参数 ${args.join(', ')} 不能为空。如为 query 参数，请进行必要的 URL 编码`)
  }

  send(views: EncodingViews, status = 200): Response {
    switch (this.encoding) {
      case 'text':
        if (views.text) return this.text(views.text(), status)
        break
      case 'markdown':
        if (views.markdown) return this.text(views.markdown(), status)
        break
      case 'html':
        if (views.html) return this.html(views.html(), status)
        break
    }

    return this.rawJson(views.json(), status)
  }
}

export type ApiHandler = (ctx: ApiContext) => Response | Promise<Response>

export function api(handler: ApiHandler): Handler<AppEnv> {
  return async (c) => {
    try {
      return await handler(new ApiContext(c))
    } catch (err) {
      return handleGlobalError()(err instanceof Error ? err : new Error(String(err)), c)
    }
  }
}
