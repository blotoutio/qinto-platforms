import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { findPixelState, saveSelection } from '../../app/db/queries/shop'
import { storeConnection } from '../../app/qinto/connection-store'
import { syncSiteSettings } from '../../app/services/site-settings.server'
import { pushSettings } from '../../app/services/tracking.server'
import type { FetchStub } from './helpers'
import { happyAdmin, json, resetDb, SETTINGS_PATH, SHOP, SITE, settingsRoutes, stubFetch, TEAM } from './helpers'

const REF = { teamId: TEAM, domainId: SITE }
let stub: FetchStub | undefined

beforeEach(async () => {
  await resetDb()
  await storeConnection(
    SHOP,
    { accessToken: 'qoa', refreshToken: 'qor', scope: '', expiresAt: new Date(Date.now() + 36e5) },
    { userId: null, userEmail: null }
  )
})
afterEach(() => stub?.restore())

describe('syncSiteSettings', () => {
  it('turns Qinto page-load capture off and sets the fallback cookie when none is set', async () => {
    stub = stubFetch(settingsRoutes({ autoCapture: { pageLoad: true }, fallbackCookie: null }))

    await expect(syncSiteSettings(SHOP, REF)).resolves.toEqual({ global: 'qinto', error: null })
    const patch = stub.calls.find((call) => call.method === 'PATCH')
    expect(JSON.parse(patch?.body ?? '')).toEqual({ autoCapture: { pageLoad: false }, fallbackCookie: 'tag_client_id' })
  })

  it('keeps a cookie the merchant set and changes nothing already right', async () => {
    stub = stubFetch(settingsRoutes({ fallbackCookie: '_shopify_y', tagGlobal: 'acme' }))

    await expect(syncSiteSettings(SHOP, REF)).resolves.toEqual({ global: 'acme', error: null })
    expect(stub.calls.map((call) => call.method)).toEqual(['GET'])
  })

  it('falls back to qinto for a global that is not a JS identifier', async () => {
    stub = stubFetch(settingsRoutes({ tagGlobal: 'a-b' }))

    await expect(syncSiteSettings(SHOP, REF)).resolves.toMatchObject({ global: 'qinto' })
  })

  it('never throws when Qinto fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    stub = stubFetch({ [`GET ${SETTINGS_PATH}`]: () => json({ error: 'forbidden' }, 403) })
    await expect(syncSiteSettings(SHOP, REF)).resolves.toEqual({ global: null, error: expect.any(String) })

    await expect(syncSiteSettings('other.myshopify.com', REF)).resolves.toMatchObject({ global: null })
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})

describe('pushSettings with Qinto settings', () => {
  beforeEach(() =>
    saveSelection(SHOP, {
      teamId: TEAM,
      teamName: null,
      domainId: SITE,
      siteName: null,
      rootDomain: 'acme.com',
      deliveryHost: 'q.acme.com',
      usingDevelopmentUrl: false
    })
  )

  it('pushes the global with the host', async () => {
    stub = stubFetch(settingsRoutes({ tagGlobal: 'acme' }))
    const admin = happyAdmin()

    await expect(pushSettings(SHOP, admin, true)).resolves.toEqual({ pushed: true })
    expect(admin.calls.find((call) => call.operation === 'BlotoutMetafieldsSet')?.variables).toMatchObject({
      metafields: [{ key: 'host' }, { key: 'global', value: 'acme' }]
    })
    expect(await findPixelState(SHOP)).toMatchObject({ pushedEnabled: true, lastPushError: null })
  })

  it('still turns tracking on when Qinto settings fail, and shows why', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    stub = stubFetch({ [`GET ${SETTINGS_PATH}`]: () => json({}, 503) })
    const admin = happyAdmin()

    await expect(pushSettings(SHOP, admin, true)).resolves.toEqual({ pushed: true })
    expect(admin.calls.find((call) => call.operation === 'BlotoutMetafieldsSet')?.variables).toMatchObject({
      metafields: [{ key: 'host' }]
    })
    expect(await findPixelState(SHOP)).toMatchObject({
      pushedEnabled: true,
      lastPushError: 'settings_unavailable'
    })
    vi.restoreAllMocks()
  })

  it('leaves Qinto alone when tracking turns off', async () => {
    stub = stubFetch({})

    await expect(pushSettings(SHOP, happyAdmin(), false)).resolves.toEqual({ pushed: true })
    expect(stub.calls).toHaveLength(0)
  })
})
