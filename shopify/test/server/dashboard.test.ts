import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { findOnboarding, findPixelState, findSelection, saveOnboarding, saveSelection, upsertPixelState } from '../../app/db/queries/shop'
import { storeConnection } from '../../app/qinto/connection-store'
import { getDashboard } from '../../app/services/dashboard.server'
import type { DashboardState } from '../../app/services/dashboard.types'
import type { FetchStub } from './helpers'
import { happyAdmin, json, qintoSite, resetDb, SHOP, SITE, stubFetch, TEAM } from './helpers'

const TEAM_B = '33333333-3333-4333-8333-333333333333'
const SITE_PATH = `/teams/${TEAM}/domains/${SITE}`
const URL_ = 'https://app.example.com/app'
const SETTINGS_URL = `https://portal.qinto.test/team/${TEAM}/domain/${SITE}/settings/general`
const DNS_PENDING = { records: [{ type: 'CNAME', name: 'q', value: 'edge.qinto.dev' }], valid: false, required: true }

let stub: FetchStub | undefined

const at = <S extends DashboardState['step']>(state: DashboardState, step: S): Extract<DashboardState, { step: S }> => {
  expect(state.step).toBe(step)
  return state as Extract<DashboardState, { step: S }>
}

const dashboard = (url = URL_) => getDashboard({ shop: SHOP, admin: happyAdmin(), url: new URL(url) })

const connect = (expiresInMs = 36e5) =>
  storeConnection(
    SHOP,
    { accessToken: 'qoa', refreshToken: 'qor', scope: 'profile', expiresAt: new Date(Date.now() + expiresInMs) },
    {
      userId: 'u1',
      userEmail: 'ops@acme.com'
    }
  )

const select = (usingDevelopmentUrl = false) =>
  saveSelection(SHOP, {
    teamId: TEAM,
    teamName: 'Acme',
    domainId: SITE,
    siteName: 'Acme',
    rootDomain: 'acme.com',
    deliveryHost: usingDevelopmentUrl ? 'acme-x7k2.qinto.dev' : 'q.acme.com',
    usingDevelopmentUrl
  })

const teams = () =>
  json({
    teams: [
      { teamId: TEAM, name: 'Acme' },
      { teamId: TEAM_B, name: null }
    ]
  })

beforeEach(resetDb)
afterEach(() => stub?.restore())

describe('getDashboard: connect', () => {
  it('asks to connect a shop that never did', async () => {
    const state = await getDashboard({ shop: SHOP, admin: happyAdmin(), url: new URL(URL_) })

    expect(state).toEqual({ step: 'connect', qinto: null })
    expect(await env.DB.prepare('select shop from stores').first()).toEqual({ shop: SHOP })
  })

  it('asks to reconnect a revoked grant, and one whose refresh fails', async () => {
    await connect()
    await env.DB.prepare('update qinto_connections set revoked_at = 1').run()
    expect(await getDashboard({ shop: SHOP, admin: happyAdmin(), url: new URL(URL_) })).toMatchObject({
      step: 'connect',
      qinto: { email: 'ops@acme.com', reconnect: true }
    })

    await connect(-1000)
    stub = stubFetch({ 'POST /oauth/token': () => json({ error: 'invalid_grant' }, 400) })
    expect(at(await dashboard(), 'connect').qinto).toEqual({ email: 'ops@acme.com', reconnect: true })
  })

  it('asks to reconnect a grant that cannot be decrypted', async () => {
    await connect()
    await env.DB.prepare(`update qinto_connections set access_token_enc = 'v1.x.y'`).run()

    expect(at(await dashboard(), 'connect').qinto).toEqual({ email: 'ops@acme.com', reconnect: true })
  })
})

describe('getDashboard: choose', () => {
  beforeEach(() => connect())

  it('lists the first team’s sites by default', async () => {
    stub = stubFetch({
      'GET /teams': teams,
      [`GET /teams/${TEAM}/domains`]: () => json({ sites: [qintoSite(), qintoSite({ name: null, status: 'pending' })] })
    })

    const state = await getDashboard({ shop: SHOP, admin: happyAdmin(), url: new URL(URL_) })

    expect(at(state, 'choose').qinto).toEqual({ email: 'ops@acme.com', reconnect: false })
    expect(at(state, 'choose').choose).toEqual({
      teams: [
        { teamId: TEAM, name: 'Acme' },
        { teamId: TEAM_B, name: TEAM_B }
      ],
      teamId: TEAM,
      sites: [
        { teamId: TEAM, domainId: SITE, name: 'Acme', domain: 'q.acme.com', deployed: true },
        { teamId: TEAM, domainId: SITE, name: 'q.acme.com', domain: 'q.acme.com', deployed: false }
      ],
      suggestedDomain: 'acme.co.uk'
    })
  })

  it('still lists sites when Shopify cannot tell the store domain', async () => {
    stub = stubFetch({ 'GET /teams': teams, [`GET /teams/${TEAM}/domains`]: () => json({ sites: [] }) })
    const admin = happyAdmin({
      BlotoutShopHosts: () => {
        throw new Error('Throttled')
      }
    })

    const state = await getDashboard({ shop: SHOP, admin, url: new URL(URL_) })
    expect(at(state, 'choose').choose).toMatchObject({ teamId: TEAM, suggestedDomain: null })
  })

  it('uses the team in the URL, then the remembered one', async () => {
    stub = stubFetch({ 'GET /teams': teams, [`GET /teams/${TEAM_B}/domains`]: () => json({ sites: [] }) })

    expect(at(await dashboard(`${URL_}?teamId=${TEAM_B}`), 'choose').choose.teamId).toBe(TEAM_B)
    await saveOnboarding(SHOP, { teamId: TEAM_B, domainId: null })
    expect(at(await dashboard(URL_), 'choose').choose.teamId).toBe(TEAM_B)
  })

  it('shows no sites when the grant has no team', async () => {
    stub = stubFetch({ 'GET /teams': () => json({ teams: [] }) })

    expect(at(await dashboard(), 'choose').choose).toEqual({ teams: [], teamId: null, sites: [], suggestedDomain: null })
  })
})

describe('getDashboard: deploy', () => {
  beforeEach(async () => {
    await connect()
    await saveOnboarding(SHOP, { teamId: TEAM, domainId: SITE })
  })

  it('fails loudly on a malformed Qinto response', async () => {
    stub = stubFetch({
      [`GET ${SITE_PATH}`]: () => json({ site: qintoSite({ status: 'pending' }) }),
      [`GET ${SITE_PATH}/dns`]: () => json(DNS_PENDING),
      'GET /teams': () => json(null)
    })

    await expect(dashboard()).rejects.toThrow(TypeError)
  })

  it('shows a pending site with its records and a link to deploy it in Qinto', async () => {
    stub = stubFetch({
      [`GET ${SITE_PATH}`]: () => json({ site: qintoSite({ status: 'pending' }) }),
      [`GET ${SITE_PATH}/dns`]: () => json(DNS_PENDING),
      'GET /teams': teams
    })

    expect(await getDashboard({ shop: SHOP, admin: happyAdmin(), url: new URL(URL_) })).toEqual({
      step: 'deploy',
      qinto: { email: 'ops@acme.com', reconnect: false },
      site: {
        teamId: TEAM,
        domainId: SITE,
        name: 'Acme',
        domain: 'q.acme.com',
        deployed: false,
        teamName: 'Acme',
        settingsUrl: SETTINGS_URL
      },
      dns: [{ type: 'CNAME', name: 'q', value: 'edge.qinto.dev', verified: false }]
    })
  })

  it('tolerates unreadable DNS and teams', async () => {
    stub = stubFetch({
      [`GET ${SITE_PATH}`]: () => json({ site: qintoSite({ status: 'pending' }) }),
      [`GET ${SITE_PATH}/dns`]: () => json({}, 500),
      'GET /teams': () => json({}, 500)
    })

    const state = at(await dashboard(), 'deploy')
    expect(state.site.teamName).toBeNull()
    expect(state.dns).toEqual([])
  })

  it('picks the site up once it is deployed', async () => {
    stub = stubFetch({
      [`GET ${SITE_PATH}`]: () => json({ site: qintoSite() }),
      [`GET ${SITE_PATH}/snippet`]: () => json({ host: 'q.acme.com', usingDevelopmentUrl: false }),
      [`GET ${SITE_PATH}/dns`]: () => json({ records: [], valid: true, required: true }),
      [`GET ${SITE_PATH}/origins`]: () => json({ originCheck: false, allowedOrigins: [] }),
      'GET /teams': teams
    })

    expect((await getDashboard({ shop: SHOP, admin: happyAdmin(), url: new URL(URL_) })).step).toBe('ready')
    expect(await findOnboarding(SHOP)).toBeUndefined()
  })

  it('falls back to choosing, once, when a deployed site has an unusable address', async () => {
    stub = stubFetch({
      [`GET ${SITE_PATH}`]: () => json({ site: qintoSite() }),
      [`GET ${SITE_PATH}/snippet`]: () => json({ host: 'evil.com/x#', usingDevelopmentUrl: false }),
      'GET /teams': teams,
      [`GET /teams/${TEAM}/domains`]: () => json({ sites: [] })
    })

    expect((await getDashboard({ shop: SHOP, admin: happyAdmin(), url: new URL(URL_) })).step).toBe('choose')
    expect(await findSelection(SHOP)).toBeUndefined()
  })

  it('falls back to choosing when the site is gone', async () => {
    stub = stubFetch({
      [`GET ${SITE_PATH}`]: () => json({ error: 'not_found' }, 404),
      'GET /teams': teams,
      [`GET /teams/${TEAM}/domains`]: () => json({ sites: [] })
    })

    expect((await getDashboard({ shop: SHOP, admin: happyAdmin(), url: new URL(URL_) })).step).toBe('choose')
    expect(await findOnboarding(SHOP)).toMatchObject({ teamId: TEAM, domainId: null })
  })
})

describe('getDashboard: ready', () => {
  beforeEach(() => connect())

  it('reports tracking, the embed and where events go', async () => {
    await select()
    await upsertPixelState(SHOP, { pushedEnabled: true, pushedAt: new Date('2026-12-08T10:00:00Z') })
    stub = stubFetch({
      [`GET ${SITE_PATH}`]: () => json({ site: qintoSite() }),
      [`GET ${SITE_PATH}/dns`]: () => json({ ...DNS_PENDING, valid: true })
    })
    const admin = happyAdmin()

    expect(await getDashboard({ shop: SHOP, admin, url: new URL(URL_) })).toEqual({
      step: 'ready',
      qinto: { email: 'ops@acme.com', reconnect: false },
      site: {
        teamId: TEAM,
        domainId: SITE,
        name: 'Acme',
        domain: 'q.acme.com',
        deployed: true,
        teamName: 'Acme',
        settingsUrl: SETTINGS_URL
      },
      tracking: { pixelOn: true, pushedAt: '2026-12-08T10:00:00.000Z', error: null },
      embed: {
        activateUrl: 'shopify://admin/themes/current/editor?context=apps&activateAppId=test-api-key/blotout-embed'
      },
      destination: { current: 'domain', domainHost: 'q.acme.com', devHost: 'acme-x7k2.qinto.dev', dnsVerified: true, dns: [] }
    })
  })

  it('falls back to what it stored when Qinto cannot be read', async () => {
    await select(true)
    stub = stubFetch({
      [`GET ${SITE_PATH}`]: () => json({}, 403),
      [`GET ${SITE_PATH}/dns`]: () => json({ records: [], valid: false, required: false })
    })

    const state = at(await dashboard(), 'ready')

    expect(state.site).toMatchObject({ name: 'Acme', domain: null, deployed: true })
    expect(state.tracking).toEqual({ pixelOn: false, pushedAt: null, error: null })
    expect(state.destination).toEqual({
      current: 'development_url',
      domainHost: null,
      devHost: 'acme-x7k2.qinto.dev',
      dnsVerified: true,
      dns: []
    })
  })

  it('names the site by its host when Qinto gave it no name', async () => {
    await saveSelection(SHOP, {
      teamId: TEAM,
      teamName: null,
      domainId: SITE,
      siteName: null,
      rootDomain: 'acme.com',
      deliveryHost: 'q.acme.com',
      usingDevelopmentUrl: false
    })
    stub = stubFetch({ [`GET ${SITE_PATH}`]: () => json({}, 500), [`GET ${SITE_PATH}/dns`]: () => json({}, 500) })

    const state = at(await dashboard(), 'ready')
    expect(state.site.name).toBe('q.acme.com')
    expect(state.destination).toMatchObject({ domainHost: 'q.acme.com', devHost: null, dnsVerified: false })
    expect(await findPixelState(SHOP)).toBeUndefined()
  })

  it('shows a chosen site as unverified when Qinto cannot be reached', async () => {
    await select()
    stub = stubFetch({})

    expect(at(await dashboard(), 'ready').destination.dnsVerified).toBe(false)
  })

  it('is unavailable, not a crash, when Qinto is down or unreachable', async () => {
    await connect()
    stub = stubFetch({ 'GET /teams': () => json({}, 503) })
    expect(await dashboard()).toEqual({ step: 'unavailable' })

    stub.restore()
    stub = stubFetch({})
    expect(await dashboard()).toEqual({ step: 'unavailable' })
  })

  it('is unavailable when the token endpoint cannot be reached', async () => {
    await connect(-1000)
    stub = stubFetch({})
    expect(await dashboard()).toEqual({ step: 'unavailable' })
  })
})
