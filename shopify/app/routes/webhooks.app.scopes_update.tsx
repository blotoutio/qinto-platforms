import { eq } from 'drizzle-orm'
import type { ActionFunctionArgs } from 'react-router'

import { db } from '../db/client'
import { sessionTable } from '../db/schema'
import { authenticate } from '../shopify.server'

export const action = async ({ request }: ActionFunctionArgs) => {
  const { payload, session } = await authenticate.webhook(request)
  const current = (payload as { current?: unknown }).current
  if (session !== undefined && Array.isArray(current)) {
    await db
      .update(sessionTable)
      .set({ scope: current.join(',') })
      .where(eq(sessionTable.id, session.id))
  }

  return new Response()
}
