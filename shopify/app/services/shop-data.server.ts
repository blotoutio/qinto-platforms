import { deleteShopData, findSelection } from '../db/queries/shop'
import { deleteVisitorData, QintoApiError } from '../qinto/client'
import { loadConnection, QintoGrantRevokedError, QintoNotConnectedError, revokeStoredGrant } from '../qinto/connection-store'
import { QintoOauthError } from '../qinto/oauth'

export type RedactedCustomer = { email?: string | null; phone?: string | null }

export const forgetShop = async (shop: string): Promise<void> => {
  await revokeStoredGrant(shop)
  await deleteShopData(shop)
}

const failureCode = (error: unknown): string => {
  if (error instanceof QintoApiError) {
    return error.code
  }
  if (error instanceof QintoOauthError) {
    return 'qinto_unavailable'
  }
  throw error
}

// Logs carry codes only: the values are the shopper's email and phone.
export const redactCustomer = async (shop: string, reference: string, customer: RedactedCustomer): Promise<void> => {
  const values = [customer.email, customer.phone].filter((value): value is string => typeof value === 'string' && value !== '')
  const selection = await findSelection(shop)
  if (values.length === 0 || selection === undefined) {
    return
  }

  try {
    const { accessToken } = await loadConnection(shop)
    const failed = (await deleteVisitorData(accessToken, selection, values, reference)).flatMap((outcome) =>
      outcome.status === 'failed' ? [outcome.error] : []
    )
    if (failed.length > 0) {
      console.warn(`customers/redact ${reference}: ${failed.join(',')}`)
    }
  } catch (error) {
    if (!(error instanceof QintoGrantRevokedError || error instanceof QintoNotConnectedError)) {
      console.warn(`customers/redact ${reference}: ${failureCode(error)}`)
    }
  }
}
