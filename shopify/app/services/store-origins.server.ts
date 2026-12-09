import type { SiteOrigins, SiteRef } from '../qinto/client'
import { getSiteOrigins, updateSiteOrigins } from '../qinto/client'

const MAX_ALLOWED_ORIGINS = 20

type OriginsState = 'allowed' | 'missing' | 'full' | 'check_off'

type OriginsStatus = { state: OriginsState; missing: string[] }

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

const assessOrigins = (current: SiteOrigins, wanted: string[], rootDomain: string): OriginsStatus => {
  if (!current.originCheck) {
    return { state: 'check_off', missing: [] }
  }

  const missing = wanted.filter((origin) => !coveredByRoot(origin, rootDomain) && !current.allowedOrigins.includes(origin))
  if (missing.length === 0) {
    return { state: 'allowed', missing }
  }

  return { state: current.allowedOrigins.length + missing.length > MAX_ALLOWED_ORIGINS ? 'full' : 'missing', missing }
}

/** Only ever appends: the merchant's own entries are never removed, so a full list is reported, not trimmed. */
export const ensureStoreOrigins = async (
  token: string,
  site: SiteRef & { rootDomain: string },
  wanted: string[]
): Promise<OriginsStatus> => {
  const current = await getSiteOrigins(token, site)
  const status = assessOrigins(current, wanted, site.rootDomain)
  if (status.state !== 'missing') {
    return status
  }

  await updateSiteOrigins(token, site, [...current.allowedOrigins, ...status.missing])
  return { state: 'allowed', missing: [] }
}
