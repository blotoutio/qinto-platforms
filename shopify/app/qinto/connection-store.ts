import { eq } from 'drizzle-orm'

import { db } from '../db/client'
import { qintoConnections } from '../db/schema'
import { qintoConfig } from './config'
import type { QintoGrant } from './oauth'
import { QintoOauthError, refreshGrant, revokeToken } from './oauth'
import { decryptSecret, encryptSecret, secretAad } from './secret'

export type QintoConnection = { shop: string; accessToken: string; userId: string | null; userEmail: string | null }

/** Qinto revokes the whole grant when a rotated refresh token is replayed, so this is terminal: reconnect, never retry. */
export class QintoGrantRevokedError extends Error {
  constructor(shop: string) {
    super(`Qinto grant for ${shop} is no longer valid`)
    this.name = 'QintoGrantRevokedError'
  }
}

export class QintoNotConnectedError extends Error {
  constructor(shop: string) {
    super(`${shop} has no Qinto connection`)
    this.name = 'QintoNotConnectedError'
  }
}

const accessAad = (shop: string): string => secretAad('qinto_connections', shop, 'access_token_enc')
const refreshAad = (shop: string): string => secretAad('qinto_connections', shop, 'refresh_token_enc')

const encryptTokens = async (shop: string, grant: QintoGrant) => {
  const kek = qintoConfig().tokenKek
  return {
    accessTokenEnc: await encryptSecret(kek, grant.accessToken, accessAad(shop)),
    accessTokenExpiresAt: grant.expiresAt,
    scope: grant.scope,
    // RFC 6749 §6 makes a new refresh token optional; keep the old one when none came back.
    ...(grant.refreshToken === null ? {} : { refreshTokenEnc: await encryptSecret(kek, grant.refreshToken, refreshAad(shop)) })
  }
}

type QintoIdentity = { userId: string | null; userEmail: string | null }

export const storeConnection = async (shop: string, grant: QintoGrant, identity: QintoIdentity): Promise<void> => {
  const row = {
    refreshTokenEnc: null,
    ...(await encryptTokens(shop, grant)),
    qintoUserId: identity.userId,
    qintoUserEmail: identity.userEmail,
    connectedAt: new Date(),
    revokedAt: null
  }
  await db
    .insert(qintoConnections)
    .values({ shop, ...row })
    .onConflictDoUpdate({ target: qintoConnections.shop, set: row })
}

const findRow = async (shop: string) => {
  const [row] = await db.select().from(qintoConnections).where(eq(qintoConnections.shop, shop)).limit(1)
  return row
}

export const findConnection = async (shop: string): Promise<{ email: string | null; revoked: boolean } | undefined> => {
  const row = await findRow(shop)
  return row === undefined ? undefined : { email: row.qintoUserEmail, revoked: row.revokedAt !== null }
}

export const deleteConnection = async (shop: string): Promise<void> => {
  await db.delete(qintoConnections).where(eq(qintoConnections.shop, shop))
}

const markRevoked = async (shop: string): Promise<never> => {
  await db.update(qintoConnections).set({ revokedAt: new Date() }).where(eq(qintoConnections.shop, shop))
  throw new QintoGrantRevokedError(shop)
}

const REFRESH_BEFORE_MS = 60_000

type Row = NonNullable<Awaited<ReturnType<typeof findRow>>>

const isLive = (row: Row): boolean => row.revokedAt === null && row.accessTokenExpiresAt.getTime() - REFRESH_BEFORE_MS > Date.now()

/** Two requests near expiry present the same refresh token; the loser sees a replay, so look again before revoking. */
const refreshOrRevoke = async (row: Row): Promise<string> => {
  if (row.refreshTokenEnc === null) {
    return markRevoked(row.shop)
  }

  try {
    const grant = await refreshGrant(await decryptSecret(qintoConfig().tokenKek, row.refreshTokenEnc, refreshAad(row.shop)))
    await db
      .update(qintoConnections)
      .set(await encryptTokens(row.shop, grant))
      .where(eq(qintoConnections.shop, row.shop))
    return grant.accessToken
  } catch (error) {
    if (!(error instanceof QintoOauthError && error.code === 'invalid_grant')) {
      throw error
    }

    const latest = await findRow(row.shop)
    if (latest !== undefined && latest.accessTokenEnc !== row.accessTokenEnc && isLive(latest)) {
      return decryptSecret(qintoConfig().tokenKek, latest.accessTokenEnc, accessAad(row.shop))
    }

    return markRevoked(row.shop)
  }
}

export const loadConnection = async (shop: string): Promise<QintoConnection> => {
  const row = await findRow(shop)
  if (row === undefined) {
    throw new QintoNotConnectedError(shop)
  }

  if (row.revokedAt !== null) {
    throw new QintoGrantRevokedError(shop)
  }

  const accessToken = isLive(row)
    ? await decryptSecret(qintoConfig().tokenKek, row.accessTokenEnc, accessAad(shop))
    : await refreshOrRevoke(row)

  return { shop, accessToken, userId: row.qintoUserId, userEmail: row.qintoUserEmail }
}

export const revokeStoredGrant = async (shop: string): Promise<void> => {
  const row = await findRow(shop)
  if (row === undefined || row.revokedAt !== null) {
    return
  }

  const kek = qintoConfig().tokenKek
  const token = await (row.refreshTokenEnc === null
    ? decryptSecret(kek, row.accessTokenEnc, accessAad(shop))
    : decryptSecret(kek, row.refreshTokenEnc, refreshAad(shop))
  ).catch(() => null)
  if (token === null) {
    console.warn(`qinto grant for ${shop} could not be decrypted for revoking`)
    return
  }

  await revokeToken(token)
}
