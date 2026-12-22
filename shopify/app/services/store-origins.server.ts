import { getSiteOrigins, updateSiteOrigins } from '../qinto/client'
import type { SiteRef } from '../qinto/types'

const toOrigin = (value: string): string | null => {
  const url = URL.parse(value.includes('://') ? value : `https://${value.trim()}`)
  return url === null ? null : url.origin
}

export const storeOrigins = (shop: string, primaryDomainUrl: string | null): string[] => {
  const origins = [shop, ...(primaryDomainUrl === null ? [] : [primaryDomainUrl])].map(toOrigin)
  return [...new Set(origins.filter((origin): origin is string => origin !== null))]
}

/** The Qinto edge admits the site's root domain and its subdomains without a list entry. */
const coveredByRoot = (origin: string, rootDomain: string): boolean => {
  const host = new URL(origin).hostname
  const root = rootDomain.toLowerCase()
  return root !== '' && (host === root || host.endsWith(`.${root}`))
}

/** Only ever appends: the merchant's own entries are never removed, and Qinto refuses a list over its cap. */
export const ensureStoreOrigins = async (token: string, site: SiteRef & { rootDomain: string }, wanted: string[]): Promise<void> => {
  const current = await getSiteOrigins(token, site)
  if (!current.originCheck) {
    return
  }

  const missing = wanted.filter((origin) => !coveredByRoot(origin, site.rootDomain) && !current.allowedOrigins.includes(origin))
  if (missing.length > 0) {
    await updateSiteOrigins(token, site, [...current.allowedOrigins, ...missing])
  }
}
