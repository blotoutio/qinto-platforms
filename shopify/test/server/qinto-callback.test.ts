import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { db } from '../../app/db/client'
import { putOauthState } from '../../app/db/queries/oauth-states'
import { qintoOauthStates } from '../../app/db/schema'
import { findConnection, loadConnection } from '../../app/qinto/connection-store'
import { loader } from '../../app/routes/qinto.callback'
import type { FetchStub } from './helpers'
import { json, resetDb, SHOP, stubFetch } from './helpers'

let stub: FetchStub | undefined

const call = async (query: string) => {
  const request = new Request(`https://app.example.com/qinto/callback?${query}`)
  const response = (await loader({ request, params: {}, context: {} } as Parameters<typeof loader>[0])) as Response
  return { status: response.status, text: await response.text(), type: response.headers.get('Content-Type') }
}

beforeEach(async () => {
  await resetDb()
  await putOauthState({ state: 's1', shop: SHOP, codeVerifier: 'verifier' })
})
afterEach(() => stub?.restore())

describe('GET /qinto/callback', () => {
  it('exchanges the code, stores the grant and keeps every token out of the page', async () => {
    stub = stubFetch({
      'POST /oauth/token': () => json({ access_token: 'qoa_secret', refresh_token: 'qor_secret', expires_in: 3600, scope: 'profile' }),
      'GET /me': () => json({ user: { userId: 'u1', email: 'ops@acme.com' } })
    })

    const page = await call('state=s1&code=c1')

    expect(page).toMatchObject({ status: 200, type: 'text/html; charset=utf-8' })
    expect(page.text).toContain('Connected. You can close this window.')
    expect(page.text).not.toMatch(/qoa_|qor_/)
    expect(new URLSearchParams(stub.calls[0]?.body).get('redirect_uri')).toBe('https://app.example.com/qinto/callback')
    await expect(loadConnection(SHOP)).resolves.toMatchObject({ accessToken: 'qoa_secret' })
    await expect(findConnection(SHOP)).resolves.toMatchObject({ email: 'ops@acme.com' })
  })

  it('accepts a grant with no user or lifetime, without refreshing it straight away', async () => {
    stub = stubFetch({ 'POST /oauth/token': () => json({ access_token: 'qoa' }), 'GET /me': () => json({ user: null }) })

    expect((await call('state=s1&code=c1')).status).toBe(200)
    await expect(loadConnection(SHOP)).resolves.toMatchObject({ accessToken: 'qoa' })
    await expect(findConnection(SHOP)).resolves.toMatchObject({ email: null })
  })

  it('revokes the issued grant when it cannot be kept', async () => {
    stub = stubFetch({
      'POST /oauth/token': () => json({ access_token: 'qoa', refresh_token: 'qor', expires_in: 3600 }),
      'GET /me': () => json({}, 500),
      'POST /oauth/revoke': () => new Response(null)
    })

    expect((await call('state=s1&code=c1')).status).toBe(502)
    expect(new URLSearchParams(stub.calls.at(-1)?.body).get('token')).toBe('qor')
    await expect(loadConnection(SHOP)).rejects.toThrow()

    stub.restore()
    await putOauthState({ state: 's2', shop: SHOP, codeVerifier: 'v' })
    stub = stubFetch({
      'POST /oauth/token': () => json({ access_token: 'qoa', expires_in: 3600 }),
      'GET /me': () => json({}, 401),
      'POST /oauth/revoke': () => new Response(null)
    })

    expect((await call('state=s2&code=c1')).status).toBe(502)
    expect(new URLSearchParams(stub.calls.at(-1)?.body).get('token')).toBe('qoa')
  })

  it('consumes the state once', async () => {
    stub = stubFetch({ 'POST /oauth/token': () => json({ error: 'invalid_grant' }, 400) })

    expect((await call('state=s1&code=c1')).status).toBe(502)
    expect((await call('state=s1&code=c1')).status).toBe(400)
    expect((await call('code=c1')).status).toBe(400)
  })

  it('refuses an expired state and a declined consent', async () => {
    await db.update(qintoOauthStates).set({ createdAt: new Date(Date.now() - 11 * 60 * 1000) })
    expect((await call('state=s1&code=c1')).text).toContain('expired')

    await putOauthState({ state: 's2', shop: SHOP, codeVerifier: 'v' })
    const declined = await call('state=s2&error=access_denied')
    expect(declined.status).toBe(400)
    expect(declined.text).toContain('did not authorize')
    expect(await env.DB.prepare('select count(*) as n from qinto_oauth_states').first()).toEqual({ n: 0 })
  })

  it('uses the loopback callback in local dev', async () => {
    const original = env.QINTO_DEV_CALLBACK_ORIGIN
    Object.assign(env, { QINTO_DEV_CALLBACK_ORIGIN: 'http://localhost:3000' })
    stub = stubFetch({ 'POST /oauth/token': () => json({}, 400) })

    await call('state=s1&code=c1')

    expect(new URLSearchParams(stub.calls[0]?.body).get('redirect_uri')).toBe('http://localhost:3000/qinto/callback')
    Object.assign(env, { QINTO_DEV_CALLBACK_ORIGIN: original })
  })
})
