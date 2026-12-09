export type QintoGrant = { accessToken: string; refreshToken: string | null; scope: string; expiresAt: Date }

export type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: unknown; scope?: string; error?: string }

export type QintoConnection = { shop: string; accessToken: string; userId: string | null; userEmail: string | null }

export type QintoIdentity = { userId: string | null; userEmail: string | null }

export type QintoConfig = {
  apiOrigin: string
  authorizeOrigin: string
  clientId: string
  clientSecret: string
  tokenKek: string
  appUrl: string
  devCallbackOrigin?: string
}

export type QintoEnv = Pick<
  Env,
  'QINTO_API_ORIGIN' | 'QINTO_AUTHORIZE_ORIGIN' | 'QINTO_CLIENT_ID' | 'QINTO_CLIENT_SECRET' | 'TOKEN_KEK' | 'SHOPIFY_APP_URL'
> & { QINTO_DEV_CALLBACK_ORIGIN?: string | undefined }

export type QintoTeam = { teamId: string; name: string | null }

export type QintoSite = {
  domainId: string
  name: string | null
  domain: string
  rootDomain: string
  status: 'pending' | 'active'
  developmentUrl: string | null
  deliveryMode: 'domain' | 'development_url'
}

export type QintoMe = { user: { userId: string; email: string } | null }

export type QintoDnsRecord = { type: string; name: string; value: string }

export type QintoSiteDns = { records: QintoDnsRecord[]; valid: boolean; required: boolean }

export type SiteOrigins = { originCheck: boolean; allowedOrigins: string[] }

export type SiteRef = { teamId: string; domainId: string }

export type SiteSettings = { tagGlobal: string | null; fallbackCookie: string | null; autoCapture: { pageLoad: boolean } }

export type DeleteOutcome = { status: 'ok' } | { status: 'failed'; error: string }
