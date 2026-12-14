import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { findOnboarding, findPixelState, findSelection, saveOnboarding, saveSelection } from '../../app/db/queries/shop'
import { findConnection, storeConnection } from '../../app/qinto/connection-store'
import { runIntent } from '../../app/services/dashboard.server'
import { normalizeRootDomain } from '../../app/services/site.server'
import type { FetchStub } from './helpers'
import { happyAdmin, json, qintoSite, resetDb, SHOP, SITE, settingsRoutes, stubFetch, TEAM } from './helpers'

const SITE_PATH = `/teams/${TEAM}/domains/${SITE}`
const SETTINGS_URL = `https://portal.qinto.test/team/${TEAM}/domain/${SITE}/settings/general`
let stub: FetchStub | undefined

const connect = () =>
  storeConnection(SHOP, { accessToken: 'qoa', refreshToken: 'qor', expiresAt: new Date(Date.now() + 36e5) }, 'ops@acme.com')

const select = () =>
  saveSelection(SHOP, {
    teamId: TEAM,
    teamName: 'Acme',
    domainId: SITE,
    siteName: 'Acme',
    rootDomain: 'acme.com',
    deliveryHost: 'q.acme.com',
    usingDevelopmentUrl: false
  })

const selectRoutes = (overrides: Record<string, () => Response> = {}) => ({
  [`GET ${SITE_PATH}`]: () => json({ site: qintoSite() }),
  [`GET ${SITE_PATH}/snippet`]: () => json({ host: 'q.acme.com', usingDevelopmentUrl: false }),
  'GET /teams': () => json({ teams: [{ teamId: TEAM, name: 'Acme' }] }),
  [`GET ${SITE_PATH}/origins`]: () => json({ originCheck: true, allowedOrigins: [] }),
  [`PATCH ${SITE_PATH}/origins`]: () => json({ originCheck: true, allowedOrigins: [] }),
  ...settingsRoutes(),
  ...overrides
})

const throwing = (message: unknown) => () => {
  throw message
}

beforeEach(async () => {
  await resetDb()
  await connect()
})
afterEach(() => stub?.restore())

describe('connect', () => {
  it('returns a Qinto authorize URL bound to the shop', async () => {
    const result = await runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'connect' })
    const url = new URL(result.ok ? (result.authorizeUrl ?? '') : '')

    expect(url.searchParams.get('redirect_uri')).toBe('https://app.example.com/qinto/callback')
    const row = await env.DB.prepare('select shop from qinto_oauth_states where state = ?').bind(url.searchParams.get('state')).first()
    expect(row).toEqual({ shop: SHOP })
  })
})

describe('team', () => {
  it('remembers the team, refusing anything but an id', async () => {
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'team', teamId: TEAM })).resolves.toEqual({ ok: true })
    expect(await findOnboarding(SHOP)).toMatchObject({ teamId: TEAM, domainId: null })
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'team', teamId: '../x' })).resolves.toEqual({
      ok: false,
      error: 'invalid_request'
    })
  })
})

describe('select', () => {
  const intent = { intent: 'select', teamId: TEAM, domainId: SITE } as const

  it('sends a pending site to Qinto to deploy, and never deploys it', async () => {
    stub = stubFetch({ [`GET ${SITE_PATH}`]: () => json({ site: qintoSite({ status: 'pending' }) }) })

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({
      ok: false,
      error: 'not_deployed',
      settingsUrl: SETTINGS_URL
    })
    expect(await findOnboarding(SHOP)).toMatchObject({ teamId: TEAM, domainId: SITE })
    expect(stub.calls.some((call) => call.path.includes('deploy'))).toBe(false)
  })

  it('saves a deployed site, turns the pixel and embed on, and allows the storefront origins', async () => {
    stub = stubFetch(selectRoutes())
    const admin = happyAdmin()

    await expect(runIntent({ shop: SHOP, admin }, intent)).resolves.toEqual({ ok: true })
    expect(await findSelection(SHOP)).toMatchObject({ teamName: 'Acme', deliveryHost: 'q.acme.com', rootDomain: 'acme.com' })
    expect(admin.calls.find((call) => call.operation === 'BlotoutWebPixelUpdate')?.variables).toMatchObject({
      webPixel: { settings: { host: 'q.acme.com', rootDomain: 'acme.com', enabled: 'true' } }
    })
    expect(admin.calls.some((call) => call.operation === 'BlotoutMetafieldsSet')).toBe(true)
    expect(await findPixelState(SHOP)).toMatchObject({ trackingEnabled: true, pushedEnabled: true, lastPushError: null })
    const patch = stub.calls.find((call) => call.method === 'PATCH' && call.path === `${SITE_PATH}/origins`)
    expect(JSON.parse(patch?.body ?? '')).toEqual({ allowedOrigins: ['https://acme.myshopify.com'] })
  })

  it('falls back to the site record when the snippet is unreadable', async () => {
    stub = stubFetch(
      selectRoutes({
        [`GET ${SITE_PATH}`]: () => json({ site: qintoSite({ deliveryMode: 'development_url' }) }),
        [`GET ${SITE_PATH}/snippet`]: () => json({}, 500),
        'GET /teams': () => json({ teams: [] })
      })
    )

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({ ok: true })
    expect(await findSelection(SHOP)).toMatchObject({ teamName: null, deliveryHost: 'acme-x7k2.qinto.dev', usingDevelopmentUrl: true })

    stub.restore()
    stub = stubFetch(selectRoutes({ [`GET ${SITE_PATH}/snippet`]: () => json({}, 404) }))
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({ ok: true })
    expect(await findSelection(SHOP)).toMatchObject({ deliveryHost: 'q.acme.com', usingDevelopmentUrl: false })
  })

  it('does not fall back when the snippet fails for another reason', async () => {
    for (const snippet of [() => json({ error: 'unauthenticated' }, 401), () => json({}, 400)]) {
      stub?.restore()
      stub = stubFetch(selectRoutes({ [`GET ${SITE_PATH}/snippet`]: snippet }))

      await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toMatchObject({ ok: false })
      expect(await findSelection(SHOP)).toBeUndefined()
    }
  })

  it('fails with Qinto’s slug when no host is known at all', async () => {
    stub = stubFetch(
      selectRoutes({
        [`GET ${SITE_PATH}`]: () => json({ site: qintoSite({ deliveryMode: 'development_url', developmentUrl: null }) }),
        [`GET ${SITE_PATH}/snippet`]: () => json({ error: 'host_not_ready' }, 409)
      })
    )

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({ ok: false, error: 'host_not_ready' })
  })

  it('refuses a delivery host that could smuggle a path, query or userinfo into the embed', async () => {
    for (const host of ['evil.com/x#', 'evil.com?', 'a@evil.com', 'Q.ACME.COM:443', '10.0.0.12', 'acme.123']) {
      stub?.restore()
      stub = stubFetch(selectRoutes({ [`GET ${SITE_PATH}/snippet`]: () => json({ host, usingDevelopmentUrl: false }) }))
      const admin = happyAdmin()

      await expect(runIntent({ shop: SHOP, admin }, intent)).resolves.toEqual({ ok: false, error: 'invalid_host' })
      expect(admin.calls).toHaveLength(0)
      expect(await findSelection(SHOP)).toBeUndefined()
    }
  })

  it('reports Qinto being unavailable while refreshing the grant', async () => {
    await env.DB.prepare('update qinto_connections set access_token_expires_at = 0').run()
    stub = stubFetch({ 'POST /oauth/token': () => json({}, 503) })

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({ ok: false, error: 'qinto_unavailable' })
  })

  it('asks for a reconnect when the stored grant cannot be decrypted', async () => {
    await env.DB.prepare(`update qinto_connections set access_token_enc = 'v1.x.y'`).run()

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({ ok: false, error: 'reconnect' })
  })

  it('rethrows a failure that is not Qinto’s', async () => {
    stub = stubFetch({ [`GET ${SITE_PATH}`]: () => json({}) })

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).rejects.toThrow(TypeError)
  })

  it('still selects when the push or the origins fail, and says so', async () => {
    stub = stubFetch(selectRoutes({ [`PATCH ${SITE_PATH}/origins`]: () => json({}, 500) }))
    const admin = happyAdmin({ BlotoutWebPixelUpdate: () => ({ webPixelUpdate: { userErrors: [{ message: 'Missing keys: host' }] } }) })

    await expect(runIntent({ shop: SHOP, admin }, intent)).resolves.toEqual({
      ok: true,
      message: "Shopify didn't accept the change. Try again."
    })
    expect(await findPixelState(SHOP)).toMatchObject({ trackingEnabled: true, pushedEnabled: null })
  })

  it('turns tracking on when Qinto refuses a full origins list', async () => {
    const full = Array.from({ length: 20 }, (_, index) => `https://${index}.example`)
    stub = stubFetch(
      selectRoutes({
        [`GET ${SITE_PATH}/origins`]: () => json({ originCheck: true, allowedOrigins: full }),
        [`PATCH ${SITE_PATH}/origins`]: () => json({ error: 'invalid_input' }, 400)
      })
    )

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({ ok: true })
  })

  it('refuses bad ids, and needs a connection', async () => {
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { ...intent, domainId: 'x' })).resolves.toMatchObject({
      error: 'invalid_request'
    })
    await resetDb()
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({ ok: false, error: 'not_connected' })
  })

  it('asks for a reconnect when the grant is gone', async () => {
    await env.DB.prepare('update qinto_connections set revoked_at = 1').run()
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, intent)).resolves.toEqual({ ok: false, error: 'reconnect' })
  })
})

describe('createSite', () => {
  it('creates the site and waits for it to be deployed in Qinto', async () => {
    stub = stubFetch({ [`POST /teams/${TEAM}/domains`]: () => json({ site: qintoSite({ status: 'pending' }) }) })

    const result = await runIntent(
      { shop: SHOP, admin: happyAdmin() },
      { intent: 'createSite', teamId: TEAM, rootDomain: ' https://Acme.com/ ' }
    )

    expect(result).toMatchObject({ ok: true })
    expect(JSON.parse(stub.calls[0]?.body ?? '')).toMatchObject({ rootDomain: 'acme.com' })
    expect(await findOnboarding(SHOP)).toMatchObject({ teamId: TEAM, domainId: SITE })
  })

  it('refuses a bad domain and passes Qinto’s refusal through', async () => {
    await expect(
      runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'createSite', teamId: TEAM, rootDomain: 'not a domain' })
    ).resolves.toEqual({ ok: false, error: 'invalid_domain' })
    await expect(
      runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'createSite', teamId: 'bad id', rootDomain: 'acme.com' })
    ).resolves.toMatchObject({ error: 'invalid_request' })
    stub = stubFetch({ [`POST /teams/${TEAM}/domains`]: () => json({ error: 'already_exists' }, 409) })
    await expect(
      runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'createSite', teamId: TEAM, rootDomain: 'acme.com' })
    ).resolves.toEqual({
      ok: false,
      error: 'already_exists'
    })
  })

  it('normalizes what a merchant pastes', () => {
    expect(normalizeRootDomain('http://shop.acme.co.uk/path')).toBe('shop.acme.co.uk')
    expect(normalizeRootDomain('xn--bcher-kva.example')).toBe('xn--bcher-kva.example')
    expect(normalizeRootDomain('localhost')).toBeNull()
    expect(normalizeRootDomain('-bad-.com')).toBeNull()
    expect(normalizeRootDomain('10.0.0.12')).toBeNull()
    expect(normalizeRootDomain('acme.123')).toBeNull()
    expect(normalizeRootDomain('123.acme.io')).toBe('123.acme.io')
  })
})

describe('useDomain', () => {
  const useDomain = { intent: 'useDomain' } as const
  const DEV = 'acme-x7k2.qinto.dev'
  const selectDev = () =>
    saveSelection(SHOP, {
      teamId: TEAM,
      teamName: 'Acme',
      domainId: SITE,
      siteName: 'Acme',
      rootDomain: 'acme.com',
      deliveryHost: DEV,
      usingDevelopmentUrl: true
    })
  const switchRoutes = (live: boolean, host = 'q.acme.com') =>
    selectRoutes({
      [`PUT ${SITE_PATH}/delivery`]: () => json({ mode: 'domain', live }),
      [`GET ${SITE_PATH}/snippet`]: () => json({ host, usingDevelopmentUrl: host === DEV })
    })

  it('asks Qinto to switch, then follows the host Qinto serves', async () => {
    await selectDev()
    stub = stubFetch(switchRoutes(true))
    const admin = happyAdmin()

    await expect(runIntent({ shop: SHOP, admin }, useDomain)).resolves.toEqual({ ok: true })
    expect(JSON.parse(stub.calls.find((call) => call.method === 'PUT')?.body ?? '')).toEqual({ mode: 'domain' })
    expect(await findSelection(SHOP)).toMatchObject({ deliveryHost: 'q.acme.com', usingDevelopmentUrl: false })
    expect(admin.calls.find((call) => call.operation === 'BlotoutMetafieldsSet')?.variables).toMatchObject({
      metafields: [{ value: 'q.acme.com' }, { key: 'global', value: 'qinto' }]
    })
  })

  it('stays on the Qinto URL until Qinto serves the domain', async () => {
    await selectDev()
    stub = stubFetch(switchRoutes(false, DEV))

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, useDomain)).resolves.toEqual({
      ok: true,
      message: 'Qinto is moving your site to your domain. Events keep going to the Qinto test address until it is done.'
    })
    expect(await findSelection(SHOP)).toMatchObject({ deliveryHost: DEV, usingDevelopmentUrl: true })
  })

  it('passes on what Qinto refuses, leaving the pixel alone', async () => {
    await selectDev()
    stub = stubFetch({ [`PUT ${SITE_PATH}/delivery`]: () => json({ error: 'dns_not_verified' }, 409) })
    const admin = happyAdmin()

    await expect(runIntent({ shop: SHOP, admin }, useDomain)).resolves.toEqual({ ok: false, error: 'dns_not_verified' })
    expect(admin.calls).toHaveLength(0)
    expect(await findSelection(SHOP)).toMatchObject({ deliveryHost: DEV })
  })

  it('needs a site', async () => {
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, useDomain)).resolves.toEqual({ ok: false, error: 'no_site' })
  })

  it('refuses an unsafe Qinto address without pushing it', async () => {
    await selectDev()
    stub = stubFetch(switchRoutes(true, 'a@evil.com'))
    const admin = happyAdmin()

    await expect(runIntent({ shop: SHOP, admin }, useDomain)).resolves.toEqual({ ok: false, error: 'invalid_host' })
    expect(admin.calls).toHaveLength(0)
    expect(await findSelection(SHOP)).toMatchObject({ deliveryHost: DEV })
  })

  it('keeps tracking off when the merchant turned it off', async () => {
    await selectDev()
    await runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'tracking', enabled: false })
    stub = stubFetch(switchRoutes(true))
    const admin = happyAdmin()

    await runIntent({ shop: SHOP, admin }, useDomain)
    expect(admin.calls.find((call) => call.operation === 'BlotoutWebPixelUpdate')?.variables).toMatchObject({
      webPixel: { settings: { enabled: 'false' } }
    })
  })

  it('passes a push failure on as a message', async () => {
    await selectDev()
    stub = stubFetch(switchRoutes(false))
    const admin = happyAdmin({ BlotoutWebPixel: () => ({ webPixel: null }), BlotoutWebPixelCreate: throwing('offline') })

    await expect(runIntent({ shop: SHOP, admin }, useDomain)).resolves.toEqual({
      ok: true,
      message: "Shopify couldn't be reached. Try again."
    })
  })
})

describe('tracking', () => {
  it('turns the pixel off and removes the embed host', async () => {
    await select()
    const admin = happyAdmin()

    await expect(runIntent({ shop: SHOP, admin }, { intent: 'tracking', enabled: false })).resolves.toEqual({ ok: true })
    expect(admin.calls.map((call) => call.operation)).toContain('BlotoutMetafieldsDelete')
    expect(await findPixelState(SHOP)).toMatchObject({ trackingEnabled: false, pushedEnabled: false })
  })

  it('records the intent even when Shopify refuses', async () => {
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'tracking', enabled: false })).resolves.toEqual({
      ok: false,
      error: 'no_site'
    })
    await select()
    stub = stubFetch(settingsRoutes())
    const admin = happyAdmin({ BlotoutAppInstallation: throwing(new Error('denied')) })
    await expect(runIntent({ shop: SHOP, admin }, { intent: 'tracking', enabled: true })).resolves.toEqual({
      ok: false,
      error: 'shopify_unavailable'
    })
    expect(await findPixelState(SHOP)).toMatchObject({ trackingEnabled: true, lastPushError: 'shopify_unavailable' })
  })
})

describe('changeSite and disconnect', () => {
  it('turns tracking off before forgetting the site', async () => {
    await select()
    await saveOnboarding(SHOP, { teamId: TEAM, domainId: null })
    const admin = happyAdmin()

    await expect(runIntent({ shop: SHOP, admin }, { intent: 'changeSite' })).resolves.toEqual({ ok: true })
    expect(admin.calls.find((call) => call.operation === 'BlotoutWebPixelUpdate')?.variables).toMatchObject({
      webPixel: { settings: { host: 'q.acme.com', enabled: 'false' } }
    })
    expect(await findSelection(SHOP)).toBeUndefined()
    expect(await findOnboarding(SHOP)).toBeUndefined()
    await expect(runIntent({ shop: SHOP, admin }, { intent: 'changeSite' })).resolves.toEqual({ ok: true })
  })

  it('keeps the site and the connection when tracking could not be stopped', async () => {
    await select()
    await saveOnboarding(SHOP, { teamId: TEAM, domainId: null })
    const admin = happyAdmin({ BlotoutWebPixel: () => ({ webPixel: null }), BlotoutWebPixelCreate: throwing('offline') })
    stub = stubFetch({})

    for (const intent of ['changeSite', 'disconnect'] as const) {
      await expect(runIntent({ shop: SHOP, admin }, { intent })).resolves.toEqual({ ok: false, error: 'shopify_unavailable' })
      expect(await findSelection(SHOP)).toMatchObject({ deliveryHost: 'q.acme.com' })
      expect(await findOnboarding(SHOP)).toMatchObject({ teamId: TEAM })
      expect(await findConnection(SHOP)).toMatchObject({ revoked: false })
    }
    expect(stub.calls).toHaveLength(0)
  })

  it('disconnects: pixel off, grant revoked, connection gone', async () => {
    await select()
    stub = stubFetch({ 'POST /oauth/revoke': () => new Response(null) })

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'disconnect' })).resolves.toEqual({ ok: true })
    expect(new URLSearchParams(stub.calls[0]?.body).get('token')).toBe('qor')
    expect(await findConnection(SHOP)).toBeUndefined()
    expect(await findSelection(SHOP)).toBeUndefined()
  })
})

describe('refresh', () => {
  it('re-pushes a ready site and reports a failure', async () => {
    await select()
    stub = stubFetch(selectRoutes())
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'refresh' })).resolves.toEqual({ ok: true })
    const admin = happyAdmin({ BlotoutAppInstallation: throwing(new Error('denied')) })
    await expect(runIntent({ shop: SHOP, admin }, { intent: 'refresh' })).resolves.toMatchObject({ ok: false })
  })

  it('picks up a host change made in Qinto', async () => {
    await select()
    stub = stubFetch(selectRoutes({ [`GET ${SITE_PATH}/snippet`]: () => json({ host: 'acme-x7k2.qinto.dev', usingDevelopmentUrl: true }) }))

    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'refresh' })).resolves.toEqual({ ok: true })
    expect(await findSelection(SHOP)).toMatchObject({ deliveryHost: 'acme-x7k2.qinto.dev', usingDevelopmentUrl: true })
  })

  it('checks a pending site again, and does nothing otherwise', async () => {
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'refresh' })).resolves.toEqual({ ok: true })
    await saveOnboarding(SHOP, { teamId: TEAM, domainId: SITE })
    stub = stubFetch({ [`GET ${SITE_PATH}`]: () => json({ site: qintoSite({ status: 'pending' }) }) })
    await expect(runIntent({ shop: SHOP, admin: happyAdmin() }, { intent: 'refresh' })).resolves.toMatchObject({ error: 'not_deployed' })
  })
})
