import type { NotFoundHandler } from 'hono'

import { Common } from '../common.ts'
import type { AppEnv } from '../core/env.ts'
import { jsonResponse } from '../core/response.ts'

export const NOT_FOUND_MESSAGE = '404, 接口被吃掉了，请检查！应用接口需要在 Base URL 后面带上版本号，如 /v2/60s'

export function optionsResponse(allow: string): Response {
  return jsonResponse(Common.buildJson(null, 404, NOT_FOUND_MESSAGE), 200, { Allow: allow })
}

export function notFoundResponse(): Response {
  return jsonResponse(Common.buildJson(null, 404, NOT_FOUND_MESSAGE), 404)
}

export function notFound(): NotFoundHandler<AppEnv> {
  return notFoundResponse
}
