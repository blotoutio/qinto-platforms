import { QINTO_SCOPES, QINTO_TIMEOUT_MS, qintoConfig } from './config'
import { bytesToBase64Url } from './secret'

export type QintoGrant = { accessToken: string; refreshToken: string | null; scope: string; expiresAt: Date }

export class QintoOauthError extends Error {
  readonly code: string | undefined

  constructor(message: string, code?: string) {
    super(message)
    this.name = 'QintoOauthError'
    this.code = code
  }
}

export const createPkcePair = async (): Promise<{ verifier: string; challenge: string }> => {
  const verifier = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier) as BufferSource)

  return { verifier, challenge: bytesToBase64Url(new Uint8Array(digest)) }
}

export const createState = (): string => bytesToBase64Url(crypto.getRandomValues(new Uint8Array(24)))

/** `prompt=consent` so a later connect can widen the teams instead of silently reusing the first grant's. */
export const authorizeUrl = (params: { state: string; challenge: string; redirectUri: string }): string => {
  const config = qintoConfig()
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: params.redirectUri,
    scope: QINTO_SCOPES.join(' '),
    state: params.state,
    code_challenge: params.challenge,
    code_challenge_method: 'S256',
    prompt: 'consent'
  })

  return `${config.authorizeOrigin}/oauth/authorize?${query.toString()}`
}

/** Qinto pins each client to `client_secret_basic`; the secret in the form body fails as `invalid_client`. */
const basicAuth = (): string => {
  const { clientId, clientSecret } = qintoConfig()
  return `Basic ${btoa(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`)}`
}

const postForm = (path: string, form: Record<string, string>): Promise<Response> =>
  fetch(`${qintoConfig().apiOrigin}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: basicAuth() },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(QINTO_TIMEOUT_MS)
  })

type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: unknown; scope?: string; error?: string }

const DEFAULT_EXPIRES_IN_S = 3600

const expiresInSeconds = (value: unknown): number => {
  if (value === undefined) {
    return DEFAULT_EXPIRES_IN_S
  }
  if (typeof value !== 'number' || value <= 0) {
    throw new QintoOauthError('token endpoint returned an invalid expires_in')
  }

  return value
}

const postToken = async (form: Record<string, string>): Promise<QintoGrant> => {
  const response = await postForm('/oauth/token', form).catch(() => {
    throw new QintoOauthError('token endpoint unreachable')
  })
  const body = (await response.json().catch(() => ({}))) as TokenResponse
  if (!response.ok || body.access_token === undefined) {
    throw new QintoOauthError(`token endpoint returned ${response.status}`, body.error)
  }

  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    scope: body.scope ?? '',
    expiresAt: new Date(Date.now() + expiresInSeconds(body.expires_in) * 1000)
  }
}

export const exchangeCode = (params: { code: string; verifier: string; redirectUri: string }): Promise<QintoGrant> =>
  postToken({ grant_type: 'authorization_code', code: params.code, code_verifier: params.verifier, redirect_uri: params.redirectUri })

export const refreshGrant = (refreshToken: string): Promise<QintoGrant> =>
  postToken({ grant_type: 'refresh_token', refresh_token: refreshToken })

/** Best-effort: leaving Qinto must succeed locally even when Qinto is unreachable. */
export const revokeToken = async (token: string): Promise<void> => {
  const response = await postForm('/oauth/revoke', { token }).catch(() => null)
  if (response?.ok !== true) {
    console.warn(`qinto token revoke failed: ${response?.status ?? 'network'}`)
  }
}
