import { env } from 'cloudflare:workers'
import { AppProvider } from '@shopify/shopify-app-react-router/react'
import { boundary } from '@shopify/shopify-app-react-router/server'
import type { HeadersFunction, LoaderFunctionArgs } from 'react-router'
import { Outlet, useLoaderData, useRouteError } from 'react-router'

import { authenticate } from '../shopify.server'

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request)

  return { apiKey: env.SHOPIFY_API_KEY }
}

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>()

  return (
    <AppProvider apiKey={apiKey}>
      <s-app-nav>
        {/* polaris-types' s-link has no rel; App Bridge needs rel='home' to hide the duplicate Home item. */}
        <s-link href='/app' {...{ rel: 'home' }}>
          Home
        </s-link>
        <s-link href='/app/settings'>Settings</s-link>
        <s-link href='/app/help'>Help</s-link>
      </s-app-nav>
      <Outlet />
    </AppProvider>
  )
}

export function ErrorBoundary() {
  return boundary.error(useRouteError())
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs)
