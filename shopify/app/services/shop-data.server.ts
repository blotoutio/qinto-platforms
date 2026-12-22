import { deleteShopData, findSelection } from '../db/queries/shop'
import { deleteVisitorData, QintoApiError } from '../qinto/client'
import { loadConnection, QintoGrantRevokedError, QintoNotConnectedError, revokeStoredGrant } from '../qinto/connection-store'
import { QintoOauthError } from '../qinto/oauth'
import type { RedactedCustomer } from './types'

export const forgetShop = async (shop: string): Promise<void> => {
  await revokeStoredGrant(shop)
  await deleteShopData(shop)
}

const failureCode = (error: unknown): string | null => {
  if (error instanceof QintoApiError) {
    return error.code
  }
  return error instanceof QintoOauthError ? 'qinto_unavailable' : null
}

// Shopify only retries a webhook that fails, and a retry helps only while Qinto is down: a refusal stays a refusal.
const isRetryable = (error: unknown): boolean =>
  error instanceof QintoOauthError ||
  (error instanceof QintoApiError && (error.status === 0 || error.status === 429 || error.status >= 500))

const REFUSALS = new Set(['forbidden', 'not_found', 'not_deployed'])

// Logs carry codes only: the values are the shopper's email and phone.
export const redactCustomer = async (shop: string, reference: string, customer: RedactedCustomer): Promise<void> => {
  const values = [customer.email, customer.phone].filter((value): value is string => typeof value === 'string' && value !== '')
  const selection = await findSelection(shop)
  if (values.length === 0 || selection === undefined) {
    return
  }

  let failed: string[]
  try {
    const { accessToken } = await loadConnection(shop)
    failed = (await deleteVisitorData(accessToken, selection, values, reference)).flatMap((outcome) =>
      outcome.status === 'failed' ? [outcome.error] : []
    )
  } catch (error) {
    if (error instanceof QintoGrantRevokedError || error instanceof QintoNotConnectedError) {
      return
    }
    const code = failureCode(error)
    if (code === null) {
      throw error
    }
    console.warn(`customers/redact ${reference}: ${code}`)
    if (isRetryable(error)) {
      throw error
    }
    return
  }

  if (failed.length === 0) {
    return
  }
  console.warn(`customers/redact ${reference}: ${failed.join(',')}`)
  // A second run erases only what is left, so only a refusal of every value is final.
  if (failed.some((code) => !REFUSALS.has(code))) {
    throw new Error(`customers/redact ${reference}: retry`)
  }
}
