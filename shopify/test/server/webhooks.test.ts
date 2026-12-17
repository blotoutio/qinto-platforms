import { env } from 'cloudflare:workers'
import { Session } from '@shopify/shopify-api'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { saveSelection } from '../../app/db/queries/shop'
import { storeConnection } from '../../app/qinto/connection-store'
import { action as scopesUpdate } from '../../app/routes/webhooks.app.scopes_update'
import { action as uninstalled } from '../../app/routes/webhooks.app.uninstalled'
import { action as compliance } from '../../app/routes/webhooks.compliance'
import shopify from '../../app/shopify.server'
import type { FetchStub } from './helpers'
import { json, resetDb, SHOP, SITE, stubFetch, TEAM } from './helpers'

const DELETE_PATH = `/teams/${TEAM}/domains/${SITE}/visitor-data/delete`

type Action = typeof uninstalled
let stub: FetchStub | undefined

const sign = async (body: string, secret = 'test-api-secret'): Promise<string> => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return btoa(String.fromCharCode(...new Uint8Array(mac)))
}

const deliver = async (
  action: Action,
  topic: string,
  payload: unknown,
  { secret, webhookId = 'wh-0' }: { secret?: string; webhookId?: string } = {}
): Promise<number> => {
  const body = JSON.stringify(payload)
  const request = new Request('https://app.example.com/webhooks', {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Hmac-Sha256': await sign(body, secret),
      'X-Shopify-Topic': topic,
      'X-Shopify-Shop-Domain': SHOP,
      'X-Shopify-API-Version': '2026-10',
      'X-Shopify-Webhook-Id': webhookId,
      'X-Shopify-Triggered-At': new Date().toISOString(),
      'X-Shopify-Event-Id': crypto.randomUUID()
    }
  })
  try {
    return ((await action({ request, params: {}, context: {} } as Parameters<Action>[0])) as Response).status
  } catch (thrown) {
    if (thrown instanceof Response) {
      return thrown.status
    }
    throw thrown
  }
}

const count = async (table: string): Promise<number> =>
  (await env.DB.prepare(`select count(*) as n from ${table}`).first<{ n: number }>())?.n ?? -1

const seed = async () => {
  await shopify.sessionStorage?.storeSession(
    new Session({ id: `offline_${SHOP}`, shop: SHOP, state: '', isOnline: false, accessToken: 'shpat_x', scope: 'read_pixels' })
  )
  await storeConnection(SHOP, { accessToken: 'qoa', refreshToken: 'qor', expiresAt: new Date(Date.now() + 36e5) }, null)
  await saveSelection(SHOP, {
    teamId: TEAM,
    teamName: null,
    domainId: SITE,
    siteName: null,
    rootDomain: 'acme.com',
    deliveryHost: 'q.acme.com',
    usingDevelopmentUrl: false
  })
}

beforeEach(async () => {
  await resetDb()
  await seed()
})
afterEach(() => stub?.restore())

describe('webhooks', () => {
  it('rejects a bad signature', async () => {
    expect(await deliver(uninstalled, 'app/uninstalled', {}, { secret: 'wrong-secret' })).toBe(401)
    expect(await count('qinto_connections')).toBe(1)
  })

  it('app/uninstalled revokes the Qinto grant and forgets the shop', async () => {
    stub = stubFetch({ 'POST /oauth/revoke': () => new Response(null) })

    expect(await deliver(uninstalled, 'app/uninstalled', { domain: SHOP })).toBe(200)
    expect(new URLSearchParams(stub.calls[0]?.body).get('token')).toBe('qor')
    for (const table of ['session', 'qinto_connections', 'site_selections']) {
      expect(await count(table)).toBe(0)
    }
  })

  it('app/scopes_update records the new scopes on the offline session', async () => {
    expect(await deliver(scopesUpdate, 'app/scopes_update', { current: ['read_pixels', 'write_pixels'] })).toBe(200)
    expect(await env.DB.prepare('select scope from session').first()).toEqual({ scope: 'read_pixels,write_pixels' })

    expect(await deliver(scopesUpdate, 'app/scopes_update', {})).toBe(200)
    expect(await env.DB.prepare('select scope from session').first()).toEqual({ scope: 'read_pixels,write_pixels' })
  })

  it('customers/data_request has nothing to return', async () => {
    expect(await deliver(compliance, 'customers/data_request', { customer: { id: 1 } })).toBe(200)
    expect(await count('qinto_connections')).toBe(1)
  })

  it('customers/redact erases the customer’s email and phone from the selected site', async () => {
    stub = stubFetch({ [`POST ${DELETE_PATH}`]: () => json({ results: [{ status: 'ok' }, { status: 'ok' }] }) })
    const customer = { id: 1, email: 'ada@example.com', phone: '+15555550100' }

    expect(await deliver(compliance, 'customers/redact', { customer }, { webhookId: 'wh-1' })).toBe(200)
    expect(stub.calls[0]?.auth).toBe('Bearer qoa')
    expect(JSON.parse(stub.calls[0]?.body ?? '')).toEqual({
      requests: [
        { value: 'ada@example.com', reference: 'wh-1' },
        { value: '+15555550100', reference: 'wh-1' }
      ]
    })
  })

  it('customers/redact sends only the values Shopify has', async () => {
    stub = stubFetch({ [`POST ${DELETE_PATH}`]: () => json({ results: [{ status: 'ok' }] }) })

    expect(await deliver(compliance, 'customers/redact', { customer: { id: 1, email: 'ada@example.com', phone: null } })).toBe(200)
    expect(JSON.parse(stub.calls[0]?.body ?? '').requests).toHaveLength(1)
  })

  it('customers/redact does nothing without values, a selected site or a live grant', async () => {
    stub = stubFetch({})
    const customer = { id: 1, email: 'ada@example.com' }

    expect(await deliver(compliance, 'customers/redact', { customer: { id: 1, email: '' } })).toBe(200)
    expect(await deliver(compliance, 'customers/redact', {})).toBe(200)
    await env.DB.prepare('update qinto_connections set revoked_at = 1').run()
    expect(await deliver(compliance, 'customers/redact', { customer })).toBe(200)
    await env.DB.prepare('delete from qinto_connections').run()
    expect(await deliver(compliance, 'customers/redact', { customer })).toBe(200)
    await env.DB.prepare('delete from site_selections').run()
    expect(await deliver(compliance, 'customers/redact', { customer })).toBe(200)
    expect(stub.calls).toHaveLength(0)
  })

  it('customers/redact logs only codes when Qinto refuses, and answers 200 since a retry would not help', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const customer = { id: 1, email: 'ada@example.com', phone: '+15555550100' }
    const outcomes = [
      () => json({ results: [{ status: 'ok' }, { status: 'failed', error: 'not_found' }] }),
      () => json({ error: 'not_deployed' }, 409),
      () => json({ error: 'forbidden' }, 403)
    ]
    for (const outcome of outcomes) {
      stub?.restore()
      stub = stubFetch({ [`POST ${DELETE_PATH}`]: outcome })
      expect(await deliver(compliance, 'customers/redact', { customer }, { webhookId: 'wh-2' })).toBe(200)
    }

    expect(warn.mock.calls.map(([line]) => line)).toEqual([
      'customers/redact wh-2: not_found',
      'customers/redact wh-2: not_deployed',
      'customers/redact wh-2: forbidden'
    ])
    warn.mockRestore()
  })

  it('customers/redact fails when a value is left, so Shopify sends it again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const customer = { id: 1, email: 'ada@example.com', phone: '+15555550100' }
    const outcomes = [
      () => json({ results: [{ status: 'ok' }, { status: 'failed', error: 'partly_deleted' }] }),
      () =>
        json({
          results: [
            { status: 'failed', error: 'not_found' },
            { status: 'failed', error: 'worker_unreachable' }
          ]
        })
    ]
    for (const outcome of outcomes) {
      stub?.restore()
      stub = stubFetch({ [`POST ${DELETE_PATH}`]: outcome })
      await expect(deliver(compliance, 'customers/redact', { customer }, { webhookId: 'wh-4' })).rejects.toThrow('retry')
    }

    expect(warn.mock.calls.map(([line]) => line)).toEqual([
      'customers/redact wh-4: partly_deleted',
      'customers/redact wh-4: not_found,worker_unreachable'
    ])
    warn.mockRestore()
  })

  it('customers/redact fails while Qinto is down, so Shopify retries the erasure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const customer = { id: 1, email: 'ada@example.com' }
    const outcomes = [
      () => json({}, 503),
      () => json({ error: 'rate_limited' }, 429),
      () => {
        throw new Error('offline')
      }
    ]
    for (const outcome of outcomes) {
      stub?.restore()
      stub = stubFetch({ [`POST ${DELETE_PATH}`]: outcome })
      await expect(deliver(compliance, 'customers/redact', { customer }, { webhookId: 'wh-3' })).rejects.toThrow('Qinto')
    }
    await env.DB.prepare('update qinto_connections set access_token_expires_at = 0').run()
    stub?.restore()
    stub = stubFetch({})
    await expect(deliver(compliance, 'customers/redact', { customer }, { webhookId: 'wh-3' })).rejects.toThrow()

    expect(warn.mock.calls.map(([line]) => line)).toEqual([
      'customers/redact wh-3: unknown',
      'customers/redact wh-3: rate_limited',
      'customers/redact wh-3: qinto_unavailable',
      'customers/redact wh-3: qinto_unavailable'
    ])
    warn.mockRestore()
  })

  it('customers/redact lets a non-Qinto failure fail so Shopify retries', async () => {
    await env.DB.prepare(`update qinto_connections set access_token_enc = 'v1.x.y'`).run()
    stub = stubFetch({})

    await expect(deliver(compliance, 'customers/redact', { customer: { id: 1, email: 'ada@example.com' } })).rejects.toThrow(
      'could not be decrypted'
    )
  })

  it('shop/redact deletes everything for the shop', async () => {
    stub = stubFetch({ 'POST /oauth/revoke': () => new Response(null) })

    expect(await deliver(compliance, 'shop/redact', { shop_domain: SHOP })).toBe(200)
    expect(await count('qinto_connections')).toBe(0)
    expect(await count('session')).toBe(0)
  })
})
