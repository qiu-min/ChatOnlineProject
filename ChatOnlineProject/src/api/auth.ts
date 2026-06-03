export type ChatAuthRole = 'customer' | 'agent'

interface ChatTokenResponse {
  token?: string
  accessToken?: string
  jwtToken?: string
  expiresAt?: string
  expiresAtUtc?: string
  expiresIn?: number
  expiresInSeconds?: number
}

const DEFAULT_API_BASE_URL = 'http://localhost:5119/api/Chat'
const DEFAULT_AUTH_URL = `${DEFAULT_API_BASE_URL}/auth/token`
const TOKEN_REFRESH_BUFFER_MS = 30_000

const authUrl = import.meta.env.VITE_CHAT_AUTH_URL || DEFAULT_AUTH_URL

let authContext: { account: string; role: ChatAuthRole } | null = null
let cachedToken: string | null = null
let tokenExpiresAtMs: number | null = null
let pendingTokenRequest: Promise<string> | null = null

function clearCachedToken() {
  cachedToken = null
  tokenExpiresAtMs = null
  pendingTokenRequest = null
}

function resolveExpiryMs(payload: ChatTokenResponse): number | null {
  if (typeof payload.expiresIn === 'number') {
    return Date.now() + payload.expiresIn * 1000
  }

  if (typeof payload.expiresInSeconds === 'number') {
    return Date.now() + payload.expiresInSeconds * 1000
  }

  const expiresAt = payload.expiresAtUtc || payload.expiresAt
  if (!expiresAt) return null

  const parsed = Date.parse(expiresAt)
  return Number.isNaN(parsed) ? null : parsed
}

function extractToken(payload: ChatTokenResponse | string): string {
  if (typeof payload === 'string') return payload

  const token = payload.accessToken || payload.token || payload.jwtToken
  if (!token) {
    throw new Error('JWT token response does not include a token field')
  }

  return token
}

function hasUsableToken() {
  if (!cachedToken) return false
  if (!tokenExpiresAtMs) return true

  return Date.now() + TOKEN_REFRESH_BUFFER_MS < tokenExpiresAtMs
}

async function requestJwtToken(account: string, role: ChatAuthRole): Promise<string> {
  const payload = {
    account,
    role,
    customerAccount: role === 'customer' ? account : undefined,
    serviceAgentAccount: role === 'agent' ? account : undefined,
  }

  const response = await fetch(authUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    throw new Error(`GetJwtToken failed: ${response.status}`)
  }

  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json')
    ? ((await response.json()) as ChatTokenResponse)
    : await response.text()

  const token = extractToken(body)
  tokenExpiresAtMs = typeof body === 'string' ? null : resolveExpiryMs(body)
  cachedToken = token
  return token
}

export function setChatAuthContext(account: string, role: ChatAuthRole) {
  const nextAccount = account.trim()
  if (!nextAccount) {
    throw new Error('Chat auth account is required')
  }

  if (authContext?.account === nextAccount && authContext.role === role) {
    return
  }

  authContext = { account: nextAccount, role }
  clearCachedToken()
}

export async function ensureChatAuthToken(): Promise<string> {
  if (hasUsableToken()) {
    return cachedToken as string
  }

  if (!authContext) {
    throw new Error('Chat auth context has not been initialized')
  }

  if (!pendingTokenRequest) {
    pendingTokenRequest = requestJwtToken(authContext.account, authContext.role).finally(() => {
      pendingTokenRequest = null
    })
  }

  return pendingTokenRequest
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const token = await ensureChatAuthToken()
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(input, { ...init, headers })
  if (response.status !== 401) {
    return response
  }

  clearCachedToken()
  const refreshedToken = await ensureChatAuthToken()
  headers.set('Authorization', `Bearer ${refreshedToken}`)
  return fetch(input, { ...init, headers })
}
