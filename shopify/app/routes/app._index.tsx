import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { data, useLoaderData } from 'react-router'

import { Dashboard } from '../components/dashboard'
import { parseIntent } from '../components/intent'
import { getDashboard, runIntent } from '../services/dashboard.server'
import type { IntentResult } from '../services/dashboard.types'
import { authenticate } from '../shopify.server'

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request)

  return getDashboard({ shop: session.shop, admin, url: new URL(request.url) })
}

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request)
  const intent = parseIntent(await request.formData())
  if (!intent) {
    return data<IntentResult>({ ok: false, error: "That action isn't supported. Reload the page and try again." }, { status: 400 })
  }

  return data<IntentResult>(await runIntent({ shop: session.shop, admin }, intent))
}

export default function Index() {
  return <Dashboard state={useLoaderData<typeof loader>()} />
}
