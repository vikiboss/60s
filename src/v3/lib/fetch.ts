import { HTTPException } from 'hono/http-exception'

export const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 5000): Promise<Response> {
  const { headers, ...rest } = init

  try {
    return await fetch(url, {
      ...rest,
      headers: { 'User-Agent': USER_AGENT, ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    throw new HTTPException(502, { message: '上游服务请求失败' })
  }
}

export async function fetchText(url: string, init: RequestInit = {}, timeoutMs = 5000): Promise<string> {
  const response = await fetchWithTimeout(url, init, timeoutMs)

  if (!response.ok) {
    throw new HTTPException(502, { message: `上游服务返回异常（${response.status}）` })
  }

  return response.text()
}

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 5000): Promise<T> {
  const response = await fetchWithTimeout(url, init, timeoutMs)

  if (!response.ok) {
    throw new HTTPException(502, { message: `上游服务返回异常（${response.status}）` })
  }

  try {
    return (await response.json()) as T
  } catch {
    throw new HTTPException(502, { message: '上游服务返回了无效的数据' })
  }
}
