import type { ApiError } from './types'

export function json(data: unknown, init: ResponseInit = {}, headers?: HeadersInit): Response {
  const h = new Headers(headers)
  h.set('Content-Type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify(data), { ...init, headers: h })
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  headers?: HeadersInit,
): Response {
  const body: ApiError = { error: { code, message } }
  return json(body, { status }, headers)
}

export function getAllowedOrigin(request: Request, allowedOrigins: string[]): string | null {
  const origin = request.headers.get('Origin')
  if (!origin) return null
  if (allowedOrigins.includes(origin)) return origin

  // Allow localhost/127.0.0.1 on any port for local dev.
  try {
    const url = new URL(origin)
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return origin
  } catch {
    // ignore
  }
  return null
}

export function corsHeaders(request: Request, allowedOrigins: string[]): HeadersInit {
  const origin = getAllowedOrigin(request, allowedOrigins)
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin
  }
  return headers
}

export function withCors(response: Response, request: Request, allowedOrigins: string[]): Response {
  const headers = new Headers(response.headers)
  const cors = corsHeaders(request, allowedOrigins)
  for (const [k, v] of Object.entries(cors)) headers.set(k, v)
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}
