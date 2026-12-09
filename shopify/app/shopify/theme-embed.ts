import { adminQuery, assertNoUserErrors } from './admin'
import type { AdminClient, MetafieldValue } from './types'

export const EMBED_HANDLE = 'blotout-embed'
const NAMESPACE = 'blotout'

const APP_INSTALLATION = `#graphql
query BlotoutAppInstallation { currentAppInstallation { id } }`

const HEAD_CODE = `#graphql
query BlotoutHeadCode { currentAppInstallation { metafield(namespace: "blotout", key: "head_code") { value } } }`

const METAFIELDS_SET = `#graphql
mutation BlotoutMetafieldsSet($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { userErrors { field message code } }
}`

const METAFIELDS_DELETE = `#graphql
mutation BlotoutMetafieldsDelete($metafields: [MetafieldIdentifierInput!]!) {
  metafieldsDelete(metafields: $metafields) { userErrors { field message } }
}`

const appInstallationId = async (admin: AdminClient): Promise<string> =>
  (await adminQuery<{ currentAppInstallation: { id: string } }>(admin, APP_INSTALLATION)).currentAppInstallation.id

const setMetafields = async (admin: AdminClient, values: MetafieldValue[]): Promise<void> => {
  const ownerId = await appInstallationId(admin)
  const data = await adminQuery<{ metafieldsSet: { userErrors: { message: string }[] } }>(admin, METAFIELDS_SET, {
    metafields: values.map((field) => ({ ownerId, namespace: NAMESPACE, ...field }))
  })
  assertNoUserErrors(data.metafieldsSet.userErrors)
}

const deleteMetafields = async (admin: AdminClient, keys: string[]): Promise<void> => {
  const ownerId = await appInstallationId(admin)
  const data = await adminQuery<{ metafieldsDelete: { userErrors: { message: string }[] } }>(admin, METAFIELDS_DELETE, {
    metafields: keys.map((key) => ({ ownerId, namespace: NAMESPACE, key }))
  })
  assertNoUserErrors(data.metafieldsDelete.userErrors)
}

const text = (key: string, value: string): MetafieldValue => ({ key, type: 'single_line_text_field', value })

/** The app-owned metafields the theme embed reads; `null` removes them, since an empty value is not allowed. A `null` global keeps the stored one. */
export const saveEmbedHost = async (admin: AdminClient, host: string | null, global: string | null = null): Promise<void> => {
  if (host === null) {
    return deleteMetafields(admin, ['host', 'global'])
  }

  return setMetafields(admin, global === null ? [text('host', host)] : [text('host', host), text('global', global)])
}

export const readHeadCode = async (admin: AdminClient): Promise<string> =>
  (await adminQuery<{ currentAppInstallation: { metafield: { value: string } | null } }>(admin, HEAD_CODE)).currentAppInstallation.metafield
    ?.value ?? ''

/** The embed runs this only while `host` is set, so turning tracking off stops it without losing it. */
export const saveHeadCode = async (admin: AdminClient, code: string): Promise<void> =>
  code === ''
    ? deleteMetafields(admin, ['head_code'])
    : setMetafields(admin, [{ key: 'head_code', type: 'multi_line_text_field', value: code }])

export const embedActivateUrl = (apiKey: string): string =>
  `shopify://admin/themes/current/editor?context=apps&activateAppId=${apiKey}/${EMBED_HANDLE}`
