import { consumeOauthState, putOauthState } from '../db/queries/oauth-states'
import { getMe } from '../qinto/client'
import { QINTO_CALLBACK_PATH, qintoConfig } from '../qinto/config'
import { storeConnection } from '../qinto/connection-store'
import type { QintoGrant } from '../qinto/oauth'
import { authorizeUrl, createPkcePair, createState, exchangeCode, revokeToken } from '../qinto/oauth'

/** Must be identical on the authorize and the token request; loopback in local dev, where the tunnel host rotates. */
const callbackUri = (): string => {
  const config = qintoConfig()
  return `${config.devCallbackOrigin ?? new URL(config.appUrl).origin}${QINTO_CALLBACK_PATH}`
}

/** The URL the screen opens at the top level: Qinto's consent screen refuses to render in an iframe. */
export const startConnect = async (shop: string): Promise<string> => {
  const state = createState()
  const { verifier, challenge } = await createPkcePair()
  await putOauthState({ state, shop, codeVerifier: verifier })

  return authorizeUrl({ state, challenge, redirectUri: callbackUri() })
}

type CallbackResult = { status: number; message: string }

const saveGrant = async (shop: string, grant: QintoGrant): Promise<void> => {
  const me = await getMe(grant.accessToken)
  await storeConnection(shop, grant, { userId: me.user?.userId ?? null, userEmail: me.user?.email ?? null })
}

export const completeConnect = async (url: URL): Promise<CallbackResult> => {
  const state = url.searchParams.get('state')
  const code = url.searchParams.get('code')
  const consumed = state === null ? undefined : await consumeOauthState(state)
  if (consumed === undefined) {
    return { status: 400, message: 'This connection attempt has expired. Start again from the app.' }
  }

  if (code === null) {
    return { status: 400, message: 'Qinto did not authorize the connection. Start again from the app.' }
  }

  try {
    const grant = await exchangeCode({ code, verifier: consumed.codeVerifier, redirectUri: callbackUri() })
    await saveGrant(consumed.shop, grant).catch(async (error: unknown) => {
      await revokeToken(grant.refreshToken ?? grant.accessToken)
      throw error
    })
  } catch (error) {
    console.error(`qinto code exchange failed for ${consumed.shop}: ${String(error)}`)
    return { status: 502, message: 'Connecting to Qinto failed. Start again from the app.' }
  }

  return { status: 200, message: 'Connected. You can close this window.' }
}
