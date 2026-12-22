interface AppSecrets {
  SHOPIFY_API_SECRET: string
  QINTO_CLIENT_ID: string
  QINTO_CLIENT_SECRET: string
  /** 32 random bytes, base64. Every stored Qinto token is encrypted under it; never rotate. */
  TOKEN_KEK: string
  QINTO_DEV_CALLBACK_ORIGIN?: string
}

interface Env extends AppSecrets {}

declare namespace Cloudflare {
  interface Env extends AppSecrets {}
}
