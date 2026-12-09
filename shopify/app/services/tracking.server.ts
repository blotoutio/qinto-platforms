import { findSelection, upsertPixelState } from '../db/queries/shop'
import type { AdminClient } from '../shopify/admin'
import { ShopifyUserError } from '../shopify/admin'
import { saveEmbedHost } from '../shopify/theme-embed'
import { saveWebPixel } from '../shopify/web-pixel'
import { syncSiteSettings } from './site-settings.server'

type PushError = 'no_site' | 'shopify_rejected' | 'shopify_unavailable'

export type PushResult = { pushed: true } | { pushed: false; error: PushError }

/** `pushedEnabled` is written only on success, so a failed push never makes the screen claim tracking stopped. */
export const pushSettings = async (shop: string, admin: AdminClient, enabled: boolean): Promise<PushResult> => {
  const selection = await findSelection(shop)
  if (selection === undefined) {
    return { pushed: false, error: 'no_site' }
  }

  const settings = enabled ? await syncSiteSettings(shop, selection) : { global: null, error: null }
  try {
    await saveWebPixel(admin, { host: selection.deliveryHost, rootDomain: selection.rootDomain, enabled: enabled ? 'true' : 'false' })
    await saveEmbedHost(admin, enabled ? selection.deliveryHost : null, settings.global)
  } catch (error) {
    const code = error instanceof ShopifyUserError ? 'shopify_rejected' : 'shopify_unavailable'
    console.error(`pixel settings push failed for ${shop} (enabled=${enabled}): ${error instanceof Error ? error.message : 'unknown'}`)
    await upsertPixelState(shop, { lastPushError: code })
    return { pushed: false, error: code }
  }

  await upsertPixelState(shop, { pushedEnabled: enabled, pushedAt: new Date(), lastPushError: settings.error })
  return { pushed: true }
}

export const setTrackingEnabled = async (shop: string, admin: AdminClient, enabled: boolean): Promise<PushResult> => {
  await upsertPixelState(shop, { trackingEnabled: enabled })
  return pushSettings(shop, admin, enabled)
}
