import { blob, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const timestampMs = (name: string) => integer(name, { mode: 'timestamp_ms' })
const flag = (name: string) => integer(name, { mode: 'boolean' })
const nowFn = () => new Date()

/** Shopify sessions, in the exact shape `DrizzleSessionStorageSQLite` reads and writes. */
export const sessionTable = sqliteTable('session', {
  id: text('id').primaryKey(),
  shop: text('shop').notNull(),
  state: text('state').notNull(),
  isOnline: integer('isOnline', { mode: 'boolean' }).notNull().default(false),
  scope: text('scope'),
  expires: text('expires'),
  accessToken: text('accessToken').notNull(),
  userId: blob('userId', { mode: 'bigint' }),
  firstName: text('firstName'),
  lastName: text('lastName'),
  email: text('email'),
  accountOwner: integer('accountOwner', { mode: 'boolean' }),
  locale: text('locale'),
  collaborator: integer('collaborator', { mode: 'boolean' }),
  emailVerified: integer('emailVerified', { mode: 'boolean' }),
  refreshToken: text('refreshToken'),
  refreshTokenExpires: text('refreshTokenExpires')
})

export const stores = sqliteTable('stores', {
  shop: text('shop').primaryKey(),
  installedAt: timestampMs('installed_at').notNull().$defaultFn(nowFn)
})

export const qintoConnections = sqliteTable('qinto_connections', {
  shop: text('shop').primaryKey(),
  qintoUserId: text('qinto_user_id'),
  qintoUserEmail: text('qinto_user_email'),
  accessTokenEnc: text('access_token_enc').notNull(),
  accessTokenExpiresAt: timestampMs('access_token_expires_at').notNull(),
  refreshTokenEnc: text('refresh_token_enc'),
  scope: text('scope').notNull(),
  connectedAt: timestampMs('connected_at').notNull().$defaultFn(nowFn),
  revokedAt: timestampMs('revoked_at')
})

export const qintoOauthStates = sqliteTable(
  'qinto_oauth_states',
  {
    state: text('state').primaryKey(),
    shop: text('shop').notNull(),
    codeVerifier: text('code_verifier').notNull(),
    createdAt: timestampMs('created_at').notNull().$defaultFn(nowFn)
  },
  (table) => [index('qinto_oauth_states_created_at').on(table.createdAt)]
)

export const siteSelections = sqliteTable('site_selections', {
  shop: text('shop').primaryKey(),
  teamId: text('team_id').notNull(),
  teamName: text('team_name'),
  domainId: text('domain_id').notNull(),
  siteName: text('site_name'),
  rootDomain: text('root_domain').notNull(),
  deliveryHost: text('delivery_host').notNull(),
  usingDevelopmentUrl: flag('using_development_url').notNull(),
  selectedAt: timestampMs('selected_at').notNull().$defaultFn(nowFn)
})

export const onboarding = sqliteTable('onboarding', {
  shop: text('shop').primaryKey(),
  teamId: text('team_id'),
  domainId: text('domain_id'),
  updatedAt: timestampMs('updated_at').notNull().$defaultFn(nowFn).$onUpdateFn(nowFn)
})

/** `trackingEnabled` is the merchant's intent; `pushedEnabled` is what Shopify last accepted. */
export const pixelState = sqliteTable('pixel_state', {
  shop: text('shop').primaryKey(),
  trackingEnabled: flag('tracking_enabled').notNull().default(true),
  pushedEnabled: flag('pushed_enabled'),
  pushedAt: timestampMs('pushed_at'),
  lastPushError: text('last_push_error')
})
