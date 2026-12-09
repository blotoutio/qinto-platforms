import { db } from '../../app/db/client'
import { onboarding, pixelState, qintoConnections, qintoOauthStates, sessionTable, siteSelections, stores } from '../../app/db/schema'
import type { AdminClient } from '../../app/shopify/types'

export const SHOP = 'acme.myshopify.com'
export const TEAM = '11111111-1111-4111-8111-111111111111'
export const SITE = '22222222-2222-4222-8222-222222222222'
export const QINTO = 'https://api.qinto.test'

export const resetDb = async (): Promise<void> => {
  await db.batch([
    db.delete(sessionTable),
    db.delete(stores),
    db.delete(qintoConnections),
    db.delete(qintoOauthStates),
    db.delete(siteSelections),
    db.delete(onboarding),
    db.delete(pixelState)
  ])
}

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Route = (request: Request, body: string) => Response | Promise<Response>

export type FetchStub = { calls: { method: string; path: string; body: string; auth: string | null }[]; restore: () => void }

/** Answers by `METHOD /path`; an unrouted call fails the test instead of reaching the network. */
export const stubFetch = (routes: Record<string, Route>): FetchStub => {
  const original = globalThis.fetch
  const calls: FetchStub['calls'] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input as RequestInfo, init)
    const url = new URL(request.url)
    const body = new TextDecoder().decode(await request.clone().arrayBuffer())
    const key = `${request.method} ${url.pathname}`
    calls.push({ method: request.method, path: url.pathname, body, auth: request.headers.get('Authorization') })
    const route = routes[key]
    if (route === undefined) {
      throw new Error(`unexpected fetch ${key}`)
    }
    return route(request, body)
  }) as typeof fetch

  return {
    calls,
    restore: () => {
      globalThis.fetch = original
    }
  }
}

type AdminHandler = (variables: Record<string, unknown> | undefined) => unknown

export type FakeAdmin = AdminClient & { calls: { operation: string; variables: Record<string, unknown> | undefined }[] }

/** Routes by GraphQL operation name; a handler that throws stands in for a `GraphqlQueryError`. */
export const fakeAdmin = (handlers: Record<string, AdminHandler>): FakeAdmin => {
  const calls: FakeAdmin['calls'] = []
  const graphql = async (query: string, options?: { variables?: Record<string, unknown> }) => {
    const operation = /(?:query|mutation)\s+(\w+)/.exec(query)?.[1] ?? 'unknown'
    calls.push({ operation, variables: options?.variables })
    const handler = handlers[operation]
    if (handler === undefined) {
      throw new Error(`unexpected operation ${operation}`)
    }
    return new Response(JSON.stringify({ data: handler(options?.variables) }))
  }

  return { graphql: graphql as unknown as AdminClient['graphql'], calls }
}

/** An admin where the pixel, metafield, theme and shop domain all succeed. */
export const happyAdmin = (overrides: Record<string, AdminHandler> = {}): FakeAdmin =>
  fakeAdmin({
    BlotoutWebPixel: () => ({ webPixel: { id: 'gid://shopify/WebPixel/1' } }),
    BlotoutWebPixelUpdate: () => ({ webPixelUpdate: { userErrors: [], webPixel: { id: 'gid://shopify/WebPixel/1' } } }),
    BlotoutAppInstallation: () => ({ currentAppInstallation: { id: 'gid://shopify/AppInstallation/9' } }),
    BlotoutMetafieldsSet: () => ({ metafieldsSet: { userErrors: [] } }),
    BlotoutMetafieldsDelete: () => ({ metafieldsDelete: { userErrors: [] } }),
    BlotoutShopDomain: () => ({ shop: { primaryDomain: { url: 'https://shop.acme.com' } } }),
    BlotoutShopHosts: () => ({ shop: { myshopifyDomain: 'acme.myshopify.com', primaryDomain: { host: 'www.acme.co.uk' } } }),
    ...overrides
  })

export const qintoSite = (overrides: Record<string, unknown> = {}) => ({
  domainId: SITE,
  name: 'Acme',
  domain: 'q.acme.com',
  rootDomain: 'acme.com',
  status: 'active',
  developmentUrl: 'acme-x7k2.qinto.dev',
  deliveryMode: 'domain',
  ...overrides
})

export const SETTINGS_PATH = `/teams/${TEAM}/domains/${SITE}/settings`

export const settingsRoutes = (settings: Record<string, unknown> = {}): Record<string, Route> => ({
  [`GET ${SETTINGS_PATH}`]: () =>
    json({ settings: { tagGlobal: null, fallbackCookie: 'tag_client_id', autoCapture: { pageLoad: false }, ...settings } }),
  [`PATCH ${SETTINGS_PATH}`]: () => json({ settings: {}, deployed: true })
})
