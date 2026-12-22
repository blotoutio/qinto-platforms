import { HOSTNAME } from '../../extensions/blotout-pixel/src/hostname'
import { DOMAIN_SWITCHING, errorMessage, SITE_CREATED } from '../components/messages'
import {
  clearOnboarding,
  clearSelection,
  findPixelState,
  findSelection,
  saveOnboarding,
  saveSelection,
  updateDestination
} from '../db/queries/shop'
import { createSite, getSite, getSiteSnippet, listTeams, QintoApiError, setSiteDelivery } from '../qinto/client'
import { siteSettingsUrl } from '../qinto/config'
import type { QintoSite, SiteRef } from '../qinto/types'
import { readPrimaryDomainUrl } from '../shopify/shop'
import type { AdminClient } from '../shopify/types'
import { ensureStoreOrigins, storeOrigins } from './store-origins.server'
import { pushSettings, setTrackingEnabled } from './tracking.server'
import type { IntentResult, PushResult, SiteContext } from './types'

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
    await ensureStoreOrigins(ctx.connection.accessToken, site, wanted)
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

/** Qinto keeps serving the old host until a switch is live, so the host always comes from Qinto. */
export const syncDelivery = async (ctx: SiteContext, ref: SiteRef, outcome = pushOutcome): Promise<IntentResult> => {
  const token = ctx.connection.accessToken
  const delivery = await resolveDeliveryHost(token, ref, await getSite(token, ref))
  const host = delivery.host.toLowerCase()
  if (!isDeliveryHost(host)) {
    return INVALID_HOST
  }

  await updateDestination(ctx.shop, { deliveryHost: host, usingDevelopmentUrl: delivery.usingDevelopmentUrl })
  const pixel = await findPixelState(ctx.shop)
  return outcome(await pushSettings(ctx.shop, ctx.admin, pixel?.trackingEnabled ?? true))
}

/** One way only, like Qinto: a site on its domain never goes back to the Qinto URL. */
export const useDomain = async (ctx: SiteContext): Promise<IntentResult> => {
  const selection = await findSelection(ctx.shop)
  if (selection === undefined) {
    return { ok: false, error: 'no_site' }
  }

  const { live } = await setSiteDelivery(ctx.connection.accessToken, selection, 'domain')
  const synced = await syncDelivery(ctx, selection)
  return live || !synced.ok || synced.message ? synced : { ok: true, message: DOMAIN_SWITCHING }
}

export const leaveSite = async (shop: string, admin: AdminClient): Promise<PushResult> => {
  const stopped = (await findSelection(shop)) === undefined ? ({ pushed: true } as const) : await setTrackingEnabled(shop, admin, false)
  if (stopped.pushed) {
    await clearSelection(shop)
    await clearOnboarding(shop)
  }
  return stopped
}
