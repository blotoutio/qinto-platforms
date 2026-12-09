import type { AdminClient } from './admin'
import { adminQuery, assertNoUserErrors } from './admin'

export const EMBED_HANDLE = 'blotout-embed'
const NAMESPACE = 'blotout'

const APP_INSTALLATION = `#graphql
query BlotoutAppInstallation { currentAppInstallation { id } }`

const HOST_SET = `#graphql
mutation BlotoutHostSet($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { userErrors { field message code } }
}`

const HOST_DELETE = `#graphql
mutation BlotoutHostDelete($metafields: [MetafieldIdentifierInput!]!) {
  metafieldsDelete(metafields: $metafields) { userErrors { field message } }
}`

/** The app-owned metafields the theme embed reads; `null` removes them, since an empty value is not allowed. A `null` global keeps the stored one. */
export const saveEmbedHost = async (admin: AdminClient, host: string | null, global: string | null = null): Promise<void> => {
  const { currentAppInstallation } = await adminQuery<{ currentAppInstallation: { id: string } }>(admin, APP_INSTALLATION)
  const ownerId = currentAppInstallation.id
  if (host === null) {
    const data = await adminQuery<{ metafieldsDelete: { userErrors: { message: string }[] } }>(admin, HOST_DELETE, {
      metafields: ['host', 'global'].map((key) => ({ ownerId, namespace: NAMESPACE, key }))
    })
    return assertNoUserErrors(data.metafieldsDelete.userErrors)
  }

  const values = global === null ? { host } : { host, global }
  const data = await adminQuery<{ metafieldsSet: { userErrors: { message: string }[] } }>(admin, HOST_SET, {
    metafields: Object.entries(values).map(([key, value]) => ({
      ownerId,
      namespace: NAMESPACE,
      key,
      type: 'single_line_text_field',
      value
    }))
  })
  assertNoUserErrors(data.metafieldsSet.userErrors)
}

export const embedActivateUrl = (apiKey: string): string =>
  `shopify://admin/themes/current/editor?context=apps&activateAppId=${apiKey}/${EMBED_HANDLE}`
