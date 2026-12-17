import type { ActionFunctionArgs } from 'react-router'

import { forgetShop } from '../services/shop-data.server'
import { authenticate } from '../shopify.server'

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop } = await authenticate.webhook(request)
  await forgetShop(shop)

  return new Response()
}
