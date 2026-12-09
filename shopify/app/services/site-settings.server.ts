import type { SiteRef, SiteSettings } from '../qinto/client'
import { getSiteSettings, updateSiteSettings } from '../qinto/client'
import { loadConnection } from '../qinto/connection-store'

// The web pixel sends PageView itself; embed-only tracking would need Qinto's page load back on.
const PAGE_LOAD_CAPTURE = false
const FALLBACK_COOKIE = 'tag_client_id'
const DEFAULT_GLOBAL = 'qinto'
const JS_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/

type SettingsSync = { global: string; error: null } | { global: null; error: string }

const wantedChanges = (settings: SiteSettings): Partial<SiteSettings> => ({
  ...(settings.autoCapture.pageLoad === PAGE_LOAD_CAPTURE ? {} : { autoCapture: { pageLoad: PAGE_LOAD_CAPTURE } }),
  ...(settings.fallbackCookie === null ? { fallbackCookie: FALLBACK_COOKIE } : {})
})

/** Never throws: tracking turns on even when Qinto's settings cannot be read or changed. */
export const syncSiteSettings = async (shop: string, site: SiteRef): Promise<SettingsSync> => {
  try {
    const { accessToken } = await loadConnection(shop)
    const settings = await getSiteSettings(accessToken, site)
    const changes = wantedChanges(settings)
    if (Object.keys(changes).length > 0) {
      await updateSiteSettings(accessToken, site, changes)
    }
    const global = settings.tagGlobal ?? DEFAULT_GLOBAL
    return { global: JS_IDENTIFIER.test(global) ? global : DEFAULT_GLOBAL, error: null }
  } catch (error) {
    console.warn(`qinto site settings sync failed for ${shop}: ${String(error)}`)
    return { global: null, error: 'settings_unavailable' }
  }
}
