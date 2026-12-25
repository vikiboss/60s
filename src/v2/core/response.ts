export const JSON_HEADERS = { 'Content-Type': 'application/json; charset=UTF-8' }
export const TEXT_HEADERS = { 'Content-Type': 'text/plain; charset=UTF-8' }
export const HTML_HEADERS = { 'Content-Type': 'text/html; charset=utf-8' }

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  })
}

export function textResponse(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { ...TEXT_HEADERS, ...headers },
  })
}

export function htmlResponse(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { ...HTML_HEADERS, ...headers },
  })
}

export function redirectResponse(location: string, status = 302): Response {
  return new Response(`Redirecting to ${location}.`, {
    status,
    headers: { ...TEXT_HEADERS, Location: location },
  })
}
