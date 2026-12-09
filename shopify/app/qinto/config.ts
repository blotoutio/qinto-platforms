import { env } from 'cloudflare:workers'

/** `domain:write` outranks `domain:read`, so DNS and snippet reads ride on it. */
export const QINTO_SCOPES = ['profile', 'team:read', 'domain:write', 'feature:visitor_data:write', 'offline_access'] as const

export const QINTO_CALLBACK_PATH = '/qinto/callback'

export const QINTO_TIMEOUT_MS = 10_000

type QintoConfig = {
  apiOrigin: string
  authorizeOrigin: string
  clientId: string
  clientSecret: string
  tokenKek: string
  appUrl: string
  devCallbackOrigin?: string
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConfigError'
  }
}

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Decides where an authorization code is delivered, so anything but http loopback is refused. */
const readDevCallbackOrigin = (value: string | undefined): string | undefined => {
  if (value === undefined || value === '') {
    return undefined
  }

  const url = URL.parse(value)
  if (url === null || url.protocol !== 'http:' || !LOOPBACK_HOSTNAMES.has(url.hostname)) {
    throw new ConfigError('QINTO_DEV_CALLBACK_ORIGIN must be an http loopback origin')
  }

  return url.origin
}

type QintoEnv = Pick<
  Env,
  'QINTO_API_ORIGIN' | 'QINTO_AUTHORIZE_ORIGIN' | 'QINTO_CLIENT_ID' | 'QINTO_CLIENT_SECRET' | 'TOKEN_KEK' | 'SHOPIFY_APP_URL'
> & { QINTO_DEV_CALLBACK_ORIGIN?: string | undefined }

export const readQintoConfig = (source: QintoEnv): QintoConfig => {
  const config = {
    apiOrigin: source.QINTO_API_ORIGIN,
    authorizeOrigin: source.QINTO_AUTHORIZE_ORIGIN,
    clientId: source.QINTO_CLIENT_ID,
    clientSecret: source.QINTO_CLIENT_SECRET,
    tokenKek: source.TOKEN_KEK,
    appUrl: source.SHOPIFY_APP_URL
  }
  const missing = Object.entries(config).filter(([, value]) => typeof value !== 'string' || value === '')
  if (missing.length > 0) {
    throw new ConfigError(`missing configuration: ${missing.map(([key]) => key).join(', ')}`)
  }

  const devCallbackOrigin = readDevCallbackOrigin(source.QINTO_DEV_CALLBACK_ORIGIN)

  return devCallbackOrigin === undefined ? config : { ...config, devCallbackOrigin }
}

export const qintoConfig = (): QintoConfig => readQintoConfig(env)

/** Team and site ids reach an API path, so anything but a UUID is refused before use. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isQintoId = (value: unknown): value is string => typeof value === 'string' && UUID_PATTERN.test(value)

export const siteSettingsUrl = (teamId: string, domainId: string): string =>
  `${qintoConfig().authorizeOrigin}/team/${teamId}/domain/${domainId}/settings/general`
