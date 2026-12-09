import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  deleteConnection,
  findConnection,
  loadConnection,
  QintoGrantRevokedError,
  QintoNotConnectedError,
  revokeStoredGrant,
  storeConnection
} from '../../app/qinto/connection-store'
import { QintoOauthError } from '../../app/qinto/oauth'
import type { FetchStub } from './helpers'
import { json, resetDb, SHOP, stubFetch } from './helpers'

const IDENTITY = { userId: 'u1', userEmail: 'ops@acme.com' }
const grant = (offsetMs: number, access = 'qoa_1', refresh: string | null = 'qor_1') => ({
  accessToken: access,
  refreshToken: refresh,
  scope: 'profile',
  expiresAt: new Date(Date.now() + offsetMs)
})
const raw = async (column: string): Promise<unknown> =>
  (await env.DB.prepare(`select ${column} as v from qinto_connections where shop = ?`).bind(SHOP).first<{ v: unknown }>())?.v

let stub: FetchStub | undefined

beforeEach(resetDb)
afterEach(() => stub?.restore())

describe('storeConnection', () => {
  it('encrypts both tokens and clears a past revocation', async () => {
    await storeConnection(SHOP, grant(36e5, 'qoa_plain', 'qor_plain'), IDENTITY)

    expect(String(await raw('access_token_enc'))).not.toContain('qoa_plain')
    expect(String(await raw('refresh_token_enc'))).not.toContain('qor_plain')
    await expect(findConnection(SHOP)).resolves.toEqual({ email: 'ops@acme.com', revoked: false })
  })

  it('stores no refresh ciphertext when none was granted', async () => {
    await storeConnection(SHOP, grant(36e5, 'qoa', 'qor'), IDENTITY)
    await storeConnection(SHOP, grant(36e5, 'qoa', null), IDENTITY)

    expect(await raw('refresh_token_enc')).toBeNull()
  })
})

describe('loadConnection', () => {
  it('tells never-connected from revoked', async () => {
    await expect(loadConnection(SHOP)).rejects.toThrow(QintoNotConnectedError)
    await expect(findConnection(SHOP)).resolves.toBeUndefined()

    await storeConnection(SHOP, grant(36e5), IDENTITY)
    await env.DB.prepare('update qinto_connections set revoked_at = 1').run()
    await expect(loadConnection(SHOP)).rejects.toThrow(QintoGrantRevokedError)
  })

  it('returns a live token without refreshing', async () => {
    stub = stubFetch({})
    await storeConnection(SHOP, grant(36e5), IDENTITY)

    await expect(loadConnection(SHOP)).resolves.toEqual({ shop: SHOP, accessToken: 'qoa_1', userId: 'u1', userEmail: 'ops@acme.com' })
  })

  it('refreshes near expiry and keeps the refresh token when none comes back', async () => {
    stub = stubFetch({ 'POST /oauth/token': () => json({ access_token: 'qoa_2', expires_in: 3600 }) })
    await storeConnection(SHOP, grant(1000), IDENTITY)

    await expect(loadConnection(SHOP)).resolves.toMatchObject({ accessToken: 'qoa_2' })
    expect(new URLSearchParams(stub.calls[0]?.body).get('refresh_token')).toBe('qor_1')
    await expect(loadConnection(SHOP)).resolves.toMatchObject({ accessToken: 'qoa_2' })
    expect(stub.calls).toHaveLength(1)
  })

  it('revokes when expired with nothing to refresh with', async () => {
    await storeConnection(SHOP, grant(-1000, 'qoa', null), IDENTITY)

    await expect(loadConnection(SHOP)).rejects.toThrow(QintoGrantRevokedError)
    await expect(findConnection(SHOP)).resolves.toMatchObject({ revoked: true })
  })

  it('revokes when the refresh fails and nobody else renewed', async () => {
    stub = stubFetch({ 'POST /oauth/token': () => json({ error: 'invalid_grant' }, 400) })
    await storeConnection(SHOP, grant(1000), IDENTITY)

    await expect(loadConnection(SHOP)).rejects.toThrow(QintoGrantRevokedError)
    await expect(findConnection(SHOP)).resolves.toMatchObject({ revoked: true })
  })

  it('keeps the grant when Qinto or the network fails, so the merchant need not reconnect', async () => {
    await storeConnection(SHOP, grant(1000), IDENTITY)
    stub = stubFetch({ 'POST /oauth/token': () => json({ error: 'server_error' }, 503) })
    await expect(loadConnection(SHOP)).rejects.toThrow(QintoOauthError)

    stub.restore()
    stub = stubFetch({
      'POST /oauth/token': () => {
        throw new TypeError('network down')
      }
    })
    await expect(loadConnection(SHOP)).rejects.toThrow(QintoOauthError)
    await expect(findConnection(SHOP)).resolves.toMatchObject({ revoked: false })
  })

  it('uses the token a racing request stored instead of revoking', async () => {
    await storeConnection(SHOP, grant(1000), IDENTITY)
    stub = stubFetch({
      'POST /oauth/token': async () => {
        await storeConnection(SHOP, grant(36e5, 'qoa_racer'), IDENTITY)
        return json({ error: 'invalid_grant' }, 400)
      }
    })

    await expect(loadConnection(SHOP)).resolves.toMatchObject({ accessToken: 'qoa_racer' })
  })
})

describe('revokeStoredGrant', () => {
  it('revokes the refresh token, or the access token without one', async () => {
    stub = stubFetch({ 'POST /oauth/revoke': () => new Response(null) })
    await storeConnection(SHOP, grant(36e5), IDENTITY)
    await revokeStoredGrant(SHOP)
    await storeConnection(SHOP, grant(36e5, 'qoa_only', null), IDENTITY)
    await env.DB.prepare('update qinto_connections set refresh_token_enc = null').run()
    await revokeStoredGrant(SHOP)

    expect(stub.calls.map((call) => new URLSearchParams(call.body).get('token'))).toEqual(['qor_1', 'qoa_only'])
  })

  it('skips missing, revoked and undecryptable grants', async () => {
    stub = stubFetch({})
    await revokeStoredGrant(SHOP)
    await storeConnection(SHOP, grant(36e5), IDENTITY)
    await env.DB.prepare(`update qinto_connections set refresh_token_enc = 'v1.x.y'`).run()
    await revokeStoredGrant(SHOP)
    await env.DB.prepare('update qinto_connections set revoked_at = 1').run()
    await revokeStoredGrant(SHOP)
    await deleteConnection(SHOP)

    expect(stub.calls).toHaveLength(0)
    await expect(findConnection(SHOP)).resolves.toBeUndefined()
  })
})
