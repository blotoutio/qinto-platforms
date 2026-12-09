import type { AdminApiContext } from '@shopify/shopify-app-react-router/server'

export type AdminClient = Pick<AdminApiContext, 'graphql'>

/** A mutation Shopify refused; the message is Shopify's own and safe to show. */
export class ShopifyUserError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ShopifyUserError'
  }
}

export const adminQuery = async <T>(admin: AdminClient, query: string, variables?: Record<string, unknown>): Promise<T> => {
  const response = await admin.graphql(query, variables === undefined ? {} : { variables })
  const body = (await response.json()) as { data?: T }
  if (body.data === undefined || body.data === null) {
    throw new Error('Shopify returned no data')
  }

  return body.data
}

export const assertNoUserErrors = (errors: { message: string }[]): void => {
  if (errors.length > 0) {
    throw new ShopifyUserError(errors.map((error) => error.message).join('; '))
  }
}
