import '@shopify/shopify-api/adapters/cf-worker'

import { env } from 'cloudflare:workers'
import { ApiVersion, AppDistribution, shopifyApp } from '@shopify/shopify-app-react-router/server'
import { DrizzleSessionStorageSQLite } from '@shopify/shopify-app-session-storage-drizzle'

import { db } from './db/client'
import { sessionTable } from './db/schema'
import { encryptedSessionStorage } from './shopify/session-storage'

const shopify = shopifyApp({
  apiKey: env.SHOPIFY_API_KEY,
  apiSecretKey: env.SHOPIFY_API_SECRET,
  apiVersion: ApiVersion.October26,
  scopes: env.SCOPES.split(','),
  appUrl: env.SHOPIFY_APP_URL,
  authPathPrefix: '/auth',
  sessionStorage: encryptedSessionStorage(new DrizzleSessionStorageSQLite(db, sessionTable)),
  distribution: AppDistribution.AppStore,
  future: { expiringOfflineAccessTokens: true }
})

export default shopify
export const addDocumentResponseHeaders = shopify.addDocumentResponseHeaders
export const authenticate = shopify.authenticate
