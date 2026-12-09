import type { ActionFunctionArgs } from 'react-router'

import type { RedactedCustomer } from '../services/shop-data.server'
import { forgetShop, redactCustomer } from '../services/shop-data.server'
import { authenticate } from '../shopify.server'

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload, webhookId } = await authenticate.webhook(request)
  if (topic === 'SHOP_REDACT') {
    await forgetShop(shop)
  }
  if (topic === 'CUSTOMERS_REDACT') {
    await redactCustomer(shop, webhookId, (payload as { customer?: RedactedCustomer }).customer ?? {})
  }
  if (topic === 'CUSTOMERS_DATA_REQUEST') {
    console.warn(`customers/data_request ${webhookId}: Blotout has no export, nothing to send`)
  }

  return new Response()
}
