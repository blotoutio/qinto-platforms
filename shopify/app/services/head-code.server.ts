import { headCodeError } from '../components/head-code'
import { ShopifyUserError } from '../shopify/admin'
import { saveHeadCode } from '../shopify/theme-embed'
import type { AdminClient } from '../shopify/types'
import type { IntentResult } from './types'

export const saveCustomHeadCode = async (shop: string, admin: AdminClient, input: string): Promise<IntentResult> => {
  const code = input.trim()
  const invalid = headCodeError(code)
  if (invalid) {
    return { ok: false, error: invalid }
  }

  try {
    await saveHeadCode(admin, code)
  } catch (error) {
    console.error(`custom head code save failed for ${shop}: ${error instanceof Error ? error.message : 'unknown'}`)
    return { ok: false, error: error instanceof ShopifyUserError ? 'shopify_rejected' : 'shopify_unavailable' }
  }

  return { ok: true, message: code === '' ? 'Custom code removed' : 'Custom code saved' }
}
