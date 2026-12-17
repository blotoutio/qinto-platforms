import type { AdminApiContext } from '@shopify/shopify-app-react-router/server'
import type { DrizzleSessionStorageSQLite } from '@shopify/shopify-app-session-storage-drizzle'

/** Exactly the fields `extensions/blotout-pixel/shopify.extension.toml` declares, all strings. */
export type PixelSettings = { host: string; rootDomain: string; enabled: 'true' | 'false' }

export type PixelPayload = { userErrors: { message: string }[] }

export type GraphqlErrors = { errors?: { graphQLErrors?: { extensions?: { code?: string } }[] } }

export type AdminClient = Pick<AdminApiContext, 'graphql'>

export type MetafieldValue = { key: string; type: 'single_line_text_field' | 'multi_line_text_field'; value: string }

export type SessionStore = Pick<
  DrizzleSessionStorageSQLite,
  'storeSession' | 'loadSession' | 'deleteSession' | 'deleteSessions' | 'findSessionsByShop'
>
