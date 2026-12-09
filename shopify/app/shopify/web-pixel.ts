import { GraphqlQueryError } from '@shopify/shopify-api'

import type { AdminClient } from './admin'
import { adminQuery, assertNoUserErrors } from './admin'

/** Exactly the fields `extensions/blotout-pixel/shopify.extension.toml` declares, all strings. */
type PixelSettings = { host: string; rootDomain: string; enabled: 'true' | 'false' }

const WEB_PIXEL = `#graphql
query BlotoutWebPixel { webPixel { id } }`

const WEB_PIXEL_CREATE = `#graphql
mutation BlotoutWebPixelCreate($webPixel: WebPixelInput!) {
  webPixelCreate(webPixel: $webPixel) { userErrors { field message code } webPixel { id } }
}`

const WEB_PIXEL_UPDATE = `#graphql
mutation BlotoutWebPixelUpdate($id: ID!, $webPixel: WebPixelInput!) {
  webPixelUpdate(id: $id, webPixel: $webPixel) { userErrors { field message code } webPixel { id } }
}`

type PixelPayload = { userErrors: { message: string }[] }

type GraphqlErrors = { errors?: { graphQLErrors?: { extensions?: { code?: string } }[] } }

const isNotFound = (error: unknown): boolean =>
  error instanceof GraphqlQueryError &&
  (error.body as GraphqlErrors | undefined)?.errors?.graphQLErrors?.some((e) => e.extensions?.code === 'NOT_FOUND') === true

/** Shopify answers the lookup with a NOT_FOUND error, not null, while the app has no pixel yet. */
const findPixelId = async (admin: AdminClient): Promise<string | null> => {
  try {
    return (await adminQuery<{ webPixel: { id: string } | null }>(admin, WEB_PIXEL)).webPixel?.id ?? null
  } catch (error) {
    if (isNotFound(error)) {
      return null
    }
    throw error
  }
}

export const saveWebPixel = async (admin: AdminClient, settings: PixelSettings): Promise<void> => {
  const id = await findPixelId(admin)
  const webPixel = { settings }
  const payload =
    id === null
      ? (await adminQuery<{ webPixelCreate: PixelPayload }>(admin, WEB_PIXEL_CREATE, { webPixel })).webPixelCreate
      : (await adminQuery<{ webPixelUpdate: PixelPayload }>(admin, WEB_PIXEL_UPDATE, { id, webPixel })).webPixelUpdate
  assertNoUserErrors(payload.userErrors)
}
