import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { data, useLoaderData } from 'react-router'

import { SettingsPage } from '../components/settings-page'
import { saveCustomHeadCode } from '../services/head-code.server'
import type { IntentResult } from '../services/types'
import { readHeadCode } from '../shopify/theme-embed'
import { authenticate } from '../shopify.server'

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request)

  return { headCode: await readHeadCode(admin) }
}

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request)
  const headCode = (await request.formData()).get('headCode')
  if (typeof headCode !== 'string') {
    return data<IntentResult>({ ok: false, error: 'invalid_request' }, { status: 400 })
  }

  return data<IntentResult>(await saveCustomHeadCode(session.shop, admin, headCode))
}

export default function Settings() {
  return <SettingsPage headCode={useLoaderData<typeof loader>().headCode} />
}
