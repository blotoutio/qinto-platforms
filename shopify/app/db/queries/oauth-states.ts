import { eq, lt } from 'drizzle-orm'

import { db } from '../client'
import { qintoOauthStates } from '../schema'

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000

export const putOauthState = async (input: { state: string; shop: string; codeVerifier: string }): Promise<void> => {
  await db.delete(qintoOauthStates).where(lt(qintoOauthStates.createdAt, new Date(Date.now() - OAUTH_STATE_TTL_MS)))
  await db.insert(qintoOauthStates).values({ ...input, createdAt: new Date() })
}

/** Single use: deleted before the expiry check, so a replayed or expired callback finds nothing. */
export const consumeOauthState = async (state: string): Promise<{ shop: string; codeVerifier: string } | undefined> => {
  const [row] = await db.delete(qintoOauthStates).where(eq(qintoOauthStates.state, state)).returning()
  if (row === undefined || Date.now() - row.createdAt.getTime() > OAUTH_STATE_TTL_MS) {
    return undefined
  }

  return { shop: row.shop, codeVerifier: row.codeVerifier }
}
