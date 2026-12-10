import { getDomain } from 'tldts'

import { adminQuery } from './admin'
import type { AdminClient } from './types'

const SHOP_DOMAIN = `#graphql
query BlotoutShopDomain { shop { primaryDomain { url } } }`

export const readPrimaryDomainUrl = async (admin: AdminClient): Promise<string> => {
  const data = await adminQuery<{ shop: { primaryDomain: { url: string } } }>(admin, SHOP_DOMAIN)
  return data.shop.primaryDomain.url
}

const SHOP_HOSTS = `#graphql
query BlotoutShopHosts { shop { myshopifyDomain primaryDomain { host } } }`

/** The store's own domain as a root domain (www.acme.co.uk → acme.co.uk), or null while it only has its myshopify.com address. */
export const suggestRootDomain = async (admin: AdminClient): Promise<string | null> => {
  const { shop } = await adminQuery<{ shop: { myshopifyDomain: string; primaryDomain: { host: string } } }>(admin, SHOP_HOSTS)
  const root = getDomain(shop.primaryDomain.host)
  return root && root !== getDomain(shop.myshopifyDomain) ? root : null
}
