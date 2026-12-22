import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { storeConnection } from '../../app/qinto/connection-store'
import { KEEP_ALIVE_AFTER_MS, KEEP_ALIVE_BATCH, keepGrantsAlive } from '../../app/services/grant-keep-alive.server'
import type { FetchStub } from './helpers'
import { json, resetDb, stubFetch } from './helpers'

const DAY_MS = 24 * 60 * 60 * 1000
const IDLE = -KEEP_ALIVE_AFTER_MS - DAY_MS

const connect = (shop: string, offsetMs: number, refreshToken: string | null = 'qor_old') =>
  storeConnection(shop, { accessToken: 'qoa_old', refreshToken, expiresAt: new Date(Date.now() + offsetMs) }, null)

const expiresAt = async (shop: string): Promise<number | undefined> =>
  (await env.DB.prepare('select access_token_expires_at as v from qinto_connections where shop = ?').bind(shop).first<{ v: number }>())?.v

const rotated = () => json({ access_token: 'qoa_new', refresh_token: 'qor_new', expires_in: 3600 })

let stub: FetchStub | undefined

beforeEach(resetDb)
afterEach(() => stub?.restore())

describe('keepGrantsAlive', () => {
  it('rotates only live grants left idle past the threshold', async () => {
    await connect('idle.myshopify.com', IDLE)
    await connect('recent.myshopify.com', -DAY_MS)
    await connect('fresh.myshopify.com', 36e5)
    await connect('revoked.myshopify.com', IDLE)
    await env.DB.prepare(`update qinto_connections set revoked_at = 1 where shop = 'revoked.myshopify.com'`).run()
    await connect('no-refresh.myshopify.com', IDLE, null)
    stub = stubFetch({ 'POST /oauth/token': rotated })

    await expect(keepGrantsAlive()).resolves.toEqual({ refreshed: 1, revoked: 0 })
    expect(stub.calls).toHaveLength(1)
    expect(await expiresAt('idle.myshopify.com')).toBeGreaterThan(Date.now())
  })

  it('counts a grant Qinto already let go, and moves on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await connect('dead.myshopify.com', IDLE - DAY_MS)
    await connect('idle.myshopify.com', IDLE)
    let call = 0
    stub = stubFetch({ 'POST /oauth/token': () => (call++ === 0 ? json({ error: 'invalid_grant' }, 400) : rotated()) })

    await expect(keepGrantsAlive()).resolves.toEqual({ refreshed: 1, revoked: 1 })
    expect(warn.mock.calls).toEqual([['keep-alive: Qinto grant for dead.myshopify.com is dead']])
    warn.mockRestore()
  })

  it('fails the run while Qinto is down, so the next hour tries again', async () => {
    await connect('idle.myshopify.com', IDLE)
    stub = stubFetch({ 'POST /oauth/token': () => json({ error: 'server_error' }, 503) })

    await expect(keepGrantsAlive()).rejects.toThrow()
    expect(await env.DB.prepare('select revoked_at as v from qinto_connections').first<{ v: unknown }>()).toEqual({ v: null })
  })

  it('keeps going past a shop that fails, then fails the run', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await connect('stuck.myshopify.com', IDLE - DAY_MS)
    await connect('idle.myshopify.com', IDLE)
    let call = 0
    stub = stubFetch({ 'POST /oauth/token': () => (call++ === 0 ? json({ error: 'server_error' }, 503) : rotated()) })

    await expect(keepGrantsAlive()).rejects.toThrow('keep-alive: 1 of 2 grants failed')
    expect(await expiresAt('idle.myshopify.com')).toBeGreaterThan(Date.now())
    expect(error.mock.calls[0]?.[0]).toBe('keep-alive: refreshing the Qinto grant for stuck.myshopify.com failed')
    error.mockRestore()
  })

  it('rotates at most one batch per run', async () => {
    for (let n = 0; n <= KEEP_ALIVE_BATCH; n++) {
      await connect(`s${n}.myshopify.com`, IDLE)
    }
    stub = stubFetch({ 'POST /oauth/token': rotated })

    await expect(keepGrantsAlive()).resolves.toEqual({ refreshed: KEEP_ALIVE_BATCH, revoked: 0 })
  })
})
