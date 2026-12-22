import { env } from 'cloudflare:workers'
import { Session } from '@shopify/shopify-api'
import { DrizzleSessionStorageSQLite } from '@shopify/shopify-app-session-storage-drizzle'
import { beforeEach, describe, expect, it } from 'vitest'

import { db } from '../../app/db/client'
import { sessionTable } from '../../app/db/schema'
import { encryptedSessionStorage } from '../../app/shopify/session-storage'
import { resetDb, SHOP } from './helpers'

const ID = `offline_${SHOP}`
const storage = encryptedSessionStorage(new DrizzleSessionStorageSQLite(db, sessionTable))
const session = (fields: Partial<Session> = {}) =>
  new Session({ id: ID, shop: SHOP, state: '', isOnline: false, accessToken: 'shpat_plain', refreshToken: 'shprt_plain', ...fields })
const raw = () => env.DB.prepare('select accessToken as a, refreshToken as r from session').first<{ a: string; r: string | null }>()

beforeEach(resetDb)

describe('encryptedSessionStorage', () => {
  it('stores both Shopify tokens encrypted and reads them back', async () => {
    await storage.storeSession(session())

    const row = await raw()
    expect(row?.a).toMatch(/^v1\./)
    expect(row?.r).toMatch(/^v1\./)
    expect((await storage.loadSession(ID))?.toObject()).toMatchObject({ accessToken: 'shpat_plain', refreshToken: 'shprt_plain' })
    expect((await storage.findSessionsByShop(SHOP)).map((found) => found.accessToken)).toEqual(['shpat_plain'])
  })

  it('stores a session without a refresh token', async () => {
    await storage.storeSession(new Session({ id: ID, shop: SHOP, state: '', isOnline: false, accessToken: 'shpat_plain' }))

    expect((await raw())?.r).toBeNull()
    expect((await storage.loadSession(ID))?.refreshToken).toBeUndefined()
  })

  it('treats a plain-text row as missing, so Shopify mints a new token', async () => {
    await db.insert(sessionTable).values({ id: ID, shop: SHOP, state: '', isOnline: false, accessToken: 'shpat_old' })

    await expect(storage.loadSession(ID)).resolves.toBeUndefined()
    await expect(storage.findSessionsByShop(SHOP)).resolves.toEqual([])
    await expect(storage.loadSession('offline_other.myshopify.com')).resolves.toBeUndefined()
  })

  it('deletes sessions', async () => {
    await storage.storeSession(session())
    await storage.deleteSession(ID)
    await storage.storeSession(session())
    await storage.deleteSessions([ID])

    expect(await raw()).toBeNull()
  })
})
