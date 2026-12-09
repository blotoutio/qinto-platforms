import { afterEach, describe, expect, it } from 'vitest'

import { authorizeUrl, createPkcePair, createState, exchangeCode, QintoOauthError, refreshGrant, revokeToken } from '../../app/qinto/oauth'
import type { FetchStub } from './helpers'
import { json, stubFetch } from './helpers'

let stub: FetchStub | undefined

afterEach(() => stub?.restore())

const BASIC = `Basic ${btoa('qc_test:qcs_test')}`

describe('qinto oauth', () => {
  it('builds a PKCE authorize URL that forces consent', async () => {
    const { verifier, challenge } = await createPkcePair()
    const url = new URL(authorizeUrl({ state: createState(), challenge, redirectUri: 'https://app.example.com/qinto/callback' }))

    expect(verifier).toMatch(/^[\w-]{43}$/)
    expect(url.origin + url.pathname).toBe('https://portal.qinto.test/oauth/authorize')
    expect(url.searchParams.get('scope')).toBe('profile team:read domain:write feature:visitor_data:write offline_access')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('prompt')).toBe('consent')
  })

  it('exchanges a code with HTTP Basic client auth', async () => {
    stub = stubFetch({
      'POST /oauth/token': () => json({ access_token: 'qoa', refresh_token: 'qor', expires_in: 3600, scope: 'profile' })
    })

    const grant = await exchangeCode({ code: 'c', verifier: 'v', redirectUri: 'https://app.example.com/qinto/callback' })

    expect(grant).toMatchObject({ accessToken: 'qoa', refreshToken: 'qor', scope: 'profile' })
    expect(grant.expiresAt.getTime()).toBeGreaterThan(Date.now())
    expect(stub.calls[0]?.auth).toBe(BASIC)
    expect(new URLSearchParams(stub.calls[0]?.body).get('code_verifier')).toBe('v')
  })

  it('treats a missing refresh token and scope as absent, and a missing lifetime as an hour', async () => {
    stub = stubFetch({ 'POST /oauth/token': () => json({ access_token: 'qoa2' }) })

    const grant = await refreshGrant('qor')
    expect(grant).toMatchObject({ accessToken: 'qoa2', refreshToken: null, scope: '' })
    expect(grant.expiresAt.getTime()).toBeGreaterThan(Date.now() + 3590_000)
  })

  it('rejects a lifetime that is not a positive number', async () => {
    for (const expires_in of ['soon', 0, null]) {
      stub?.restore()
      stub = stubFetch({ 'POST /oauth/token': () => json({ access_token: 'qoa2', expires_in }) })
      await expect(refreshGrant('qor')).rejects.toThrow(QintoOauthError)
    }
  })

  it('gives up on a token endpoint that does not answer in time', async () => {
    const original = globalThis.fetch
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      throw new DOMException('timed out', 'TimeoutError')
    }) as typeof fetch

    await expect(refreshGrant('qor')).rejects.toThrow(QintoOauthError)
    globalThis.fetch = original
  })

  it('throws the OAuth error code', async () => {
    stub = stubFetch({ 'POST /oauth/token': () => json({ error: 'invalid_grant' }, 400) })
    await expect(refreshGrant('qor')).rejects.toMatchObject({ code: 'invalid_grant' })

    stub.restore()
    stub = stubFetch({ 'POST /oauth/token': () => new Response('down', { status: 503 }) })
    await expect(refreshGrant('qor')).rejects.toThrow(QintoOauthError)

    stub.restore()
    stub = stubFetch({})
    await expect(refreshGrant('qor')).rejects.toThrow(QintoOauthError)
  })

  it('revokes best-effort', async () => {
    stub = stubFetch({ 'POST /oauth/revoke': () => new Response(null, { status: 200 }) })
    await revokeToken('qor')
    expect(new URLSearchParams(stub.calls[0]?.body).get('token')).toBe('qor')

    stub.restore()
    stub = stubFetch({ 'POST /oauth/revoke': () => new Response(null, { status: 500 }) })
    await expect(revokeToken('qor')).resolves.toBeUndefined()

    stub.restore()
    stub = stubFetch({})
    await expect(revokeToken('qor')).resolves.toBeUndefined()
  })
})
