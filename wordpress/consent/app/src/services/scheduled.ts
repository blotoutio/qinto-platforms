import type { Db } from '../db/client'
import { sweepNonces } from '../db/queries/nonces'
import { sweepOauthStates } from '../db/queries/oauth-states'
import { sweepUnverified } from '../db/queries/registrations'

export const sweepExpired = async (db: Db, now = Date.now()): Promise<void> => {
  await db.batch([sweepNonces(db, now), sweepOauthStates(db, now), sweepUnverified(db, now)])
}
