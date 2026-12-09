import { HOSTNAME } from '../../extensions/blotout-pixel/src/hostname'
import { errorMessage, SITE_CREATED } from '../components/messages'
import {
  clearOnboarding,
  clearSelection,
  findPixelState,
  findSelection,
  saveOnboarding,
  saveSelection,
  updateDestination
} from '../db/queries/shop'
import type { QintoSite, SiteRef } from '../qinto/client'
import { createSite, getSite, getSiteSnippet, listTeams, QintoApiError } from '../qinto/client'
import { siteSettingsUrl } from '../qinto/config'
import type { QintoConnection } from '../qinto/connection-store'
import type { AdminClient } from '../shopify/admin'
import { readPrimaryDomainUrl } from '../shopify/shop'
import type { Destination, IntentResult } from './dashboard.types'
import { ensureStoreOrigins, storeOrigins } from './store-origins.server'
import type { PushResult } from './tracking.server'
import { pushSettings, setTrackingEnabled } from './tracking.server'

export type SiteContext = { shop: string; admin: AdminClient; connection: QintoConnection }

const pushOutcome = (push: PushResult): IntentResult => (push.pushed ? { ok: true } : { ok: true, message: errorMessage(push.error) })

export const pushOrError = (push: PushResult): IntentResult => (push.pushed ? { ok: true } : { ok: false, error: push.error })

const isHostNotReady = (error: unknown): boolean =>
  error instanceof QintoApiError && (error.status === 404 || error.status >= 500 || error.code === 'host_not_ready')

const resolveDeliveryHost = async (
  token: string,
  ref: SiteRef,
  site: QintoSite
): Promise<{ host: string; usingDevelopmentUrl: boolean }> => {
  try {
    return await getSiteSnippet(token, ref)
  } catch (error) {
    if (!isHostNotReady(error)) {
      throw error
    }

    const usingDevelopmentUrl = site.deliveryMode === 'development_url'
    const host = usingDevelopmentUrl ? site.developmentUrl : site.domain
    if (host === null) {
      throw error
    }

    return { host, usingDevelopmentUrl }
  }
}

// The host lands in `<script src="https://{{host}}/q.js">`; Liquid escaping does not stop `evil.com/x#` or `a@evil.com`.
const isDeliveryHost = (host: string): boolean => HOSTNAME.test(host)

const INVALID_HOST: IntentResult = { ok: false, error: 'invalid_host' }

const allowStoreOrigins = async (ctx: SiteContext, site: SiteRef & { rootDomain: string }): Promise<void> => {
  try {
    const wanted = storeOrigins(ctx.shop, await readPrimaryDomainUrl(ctx.admin))
    const status = await ensureStoreOrigins(ctx.connection.accessToken, site, wanted)
    if (status.state === 'full') {
      console.warn(`qinto origins list is full for ${ctx.shop}`)
    }
  } catch (error) {
    console.warn(`store origins not allowed for ${ctx.shop}: ${String(error)}`)
  }
}

/** Deploying is Qinto's: a pending site is remembered and the merchant is sent to Qinto. */
export const selectSite = async (ctx: SiteContext, ref: SiteRef): Promise<IntentResult> => {
  const token = ctx.connection.accessToken
  const site = await getSite(token, ref)
  if (site.status === 'pending') {
    await saveOnboarding(ctx.shop, ref)
    return { ok: false, error: 'not_deployed', settingsUrl: siteSettingsUrl(ref.teamId, ref.domainId) }
  }

  const [delivery, teams] = await Promise.all([resolveDeliveryHost(token, ref, site), listTeams(token)])
  const host = delivery.host.toLowerCase()
  if (!isDeliveryHost(host)) {
    return INVALID_HOST
  }

  await saveSelection(ctx.shop, {
    ...ref,
    teamName: teams.find((team) => team.teamId === ref.teamId)?.name ?? null,
    siteName: site.name,
    rootDomain: site.rootDomain,
    deliveryHost: host,
    usingDevelopmentUrl: delivery.usingDevelopmentUrl
  })
  await clearOnboarding(ctx.shop)
  const push = await setTrackingEnabled(ctx.shop, ctx.admin, true)
  await allowStoreOrigins(ctx, { ...ref, rootDomain: site.rootDomain })

  return pushOutcome(push)
}

/** Accepts what a merchant pastes: a bare domain, or one with a scheme or a trailing path. */
export const normalizeRootDomain = (value: string): string | null => {
  const host = value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
  return HOSTNAME.test(host) ? host : null
}

export const createNewSite = async (ctx: SiteContext, teamId: string, rootDomain: string): Promise<IntentResult> => {
  const site = await createSite(ctx.connection.accessToken, teamId, rootDomain)
  await saveOnboarding(ctx.shop, { teamId, domainId: site.domainId })
  return { ok: true, message: SITE_CREATED }
}

export const switchDestination = async (ctx: SiteContext, target: Destination): Promise<IntentResult> => {
  const selection = await findSelection(ctx.shop)
  if (selection === undefined) {
    return { ok: false, error: 'no_site' }
  }

  const site = await getSite(ctx.connection.accessToken, selection)
  const usingDevelopmentUrl = target === 'development_url'
  const host = (usingDevelopmentUrl ? site.developmentUrl : site.domain)?.toLowerCase() ?? null
  if (host === null) {
    return { ok: false, error: 'no_development_url' }
  }

  if (!isDeliveryHost(host)) {
    return INVALID_HOST
  }

  await updateDestination(ctx.shop, { deliveryHost: host, usingDevelopmentUrl })
  const pixel = await findPixelState(ctx.shop)
  return pushOutcome(await pushSettings(ctx.shop, ctx.admin, pixel?.trackingEnabled ?? true))
}

export const leaveSite = async (shop: string, admin: AdminClient): Promise<PushResult> => {
  const stopped = (await findSelection(shop)) === undefined ? ({ pushed: true } as const) : await setTrackingEnabled(shop, admin, false)
  if (stopped.pushed) {
    await clearSelection(shop)
    await clearOnboarding(shop)
  }
  return stopped
}
