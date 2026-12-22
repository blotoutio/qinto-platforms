import { and, asc, isNotNull, isNull, lte } from 'drizzle-orm'

import { db } from '../db/client'
import { qintoConnections } from '../db/schema'
import { loadConnection, QintoGrantRevokedError } from '../qinto/connection-store'
import type { KeepAliveResult } from './types'

// Qinto expires a grant 30 days after its last rotation, and the app otherwise rotates only when the dashboard opens.
export const KEEP_ALIVE_AFTER_MS = 7 * 24 * 60 * 60 * 1000
// Keeps one run inside the Worker's subrequest limit.
export const KEEP_ALIVE_BATCH = 25

const staleShops = async (now: number): Promise<string[]> => {
  const rows = await db
    .select({ shop: qintoConnections.shop })
    .from(qintoConnections)
    .where(
      and(
        isNull(qintoConnections.revokedAt),
        isNotNull(qintoConnections.refreshTokenEnc),
        // Only a rotation mints an access token, so its expiry dates the last one.
        lte(qintoConnections.accessTokenExpiresAt, new Date(now - KEEP_ALIVE_AFTER_MS))
      )
    )
    .orderBy(asc(qintoConnections.accessTokenExpiresAt))
    .limit(KEEP_ALIVE_BATCH)
  return rows.map((row) => row.shop)
}

export const keepGrantsAlive = async (now: number = Date.now()): Promise<KeepAliveResult> => {
  const result = { refreshed: 0, revoked: 0 }
  const shops = await staleShops(now)
  let failed = 0
  for (const shop of shops) {
    try {
      await loadConnection(shop)
      result.refreshed += 1
    } catch (error) {
      if (error instanceof QintoGrantRevokedError) {
        console.warn(`keep-alive: Qinto grant for ${shop} is dead`)
        result.revoked += 1
      } else {
        console.error(`keep-alive: refreshing the Qinto grant for ${shop} failed`, error)
        failed += 1
      }
    }
  }
  if (failed > 0) {
    throw new Error(`keep-alive: ${failed} of ${shops.length} grants failed`)
  }
  return result
}
