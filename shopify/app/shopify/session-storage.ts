import { Session } from '@shopify/shopify-api'

import { qintoConfig } from '../qinto/config'
import { decryptSecret, encryptSecret, secretAad } from '../qinto/secret'
import type { SessionStore } from './types'

type Cipher = (kek: string, value: string, aad: string) => Promise<string>

const mapTokens = async (session: Session, cipher: Cipher): Promise<Session> => {
  const object = session.toObject()
  const map = async (column: 'accessToken' | 'refreshToken') => {
    const value = object[column]
    return value === undefined ? {} : { [column]: await cipher(qintoConfig().tokenKek, value, secretAad('session', session.id, column)) }
  }
  return new Session({ ...object, ...(await map('accessToken')), ...(await map('refreshToken')) })
}

// A row that will not decrypt reads as missing, so Shopify mints and stores a fresh token.
const open = (session: Session): Promise<Session | undefined> => mapTokens(session, decryptSecret).catch(() => undefined)

export const encryptedSessionStorage = (inner: SessionStore): SessionStore => ({
  storeSession: async (session) => inner.storeSession(await mapTokens(session, encryptSecret)),
  loadSession: async (id) => {
    const session = await inner.loadSession(id)
    return session === undefined ? undefined : open(session)
  },
  deleteSession: (id) => inner.deleteSession(id),
  deleteSessions: (ids) => inner.deleteSessions(ids),
  findSessionsByShop: async (shop) =>
    (await Promise.all((await inner.findSessionsByShop(shop)).map(open))).filter((session) => session !== undefined)
})
