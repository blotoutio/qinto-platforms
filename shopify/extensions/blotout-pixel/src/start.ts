import type { ExtensionApi } from '@shopify/web-pixels-extension'

import { createClient } from './client'
import { consentFrom } from './consent'
import { HOSTNAME } from './hostname'
import { identitySender } from './identity'
import { customerTraits } from './mapping'
import type { Analytics } from './subscriptions'
import { subscribeAll } from './subscriptions'
import type { Page } from './tag'
import { loadTag, pageOf } from './tag'

export type PixelApi = Pick<ExtensionApi, 'settings' | 'analytics' | 'browser' | 'init' | 'customerPrivacy'>

const setting = (value: unknown): string => (typeof value === 'string' ? value.trim().toLowerCase() : '')

// Before consent, Shopify sends every visitor the same all-zeros client id.
const PLACEHOLDER_CLIENT = '00000000-'

export const startPixel = (api: PixelApi, win: Window): void => {
  const host = setting(api.settings['host'])
  const rootDomain = setting(api.settings['rootDomain'])
  if (setting(api.settings['enabled']) !== 'true' || !HOSTNAME.test(host) || !HOSTNAME.test(rootDomain)) {
    return
  }

  const analytics = api.analytics as unknown as Analytics
  let page: Page = pageOf(api.init.context.document)
  let clientId: string | undefined
  // Shopify sends clientId only with an event, so the first one settles whether the page has it.
  const clientSeen = new Promise<void>((resolve) => {
    analytics.subscribe('all_events', (event) => {
      if (!clientId && event.clientId && !event.clientId.startsWith(PLACEHOLDER_CLIENT)) {
        clientId = event.clientId
      }
      resolve()
    })
  })

  const tag = loadTag({ host, rootDomain, cookie: api.browser.cookie, win, page: () => page, clientId: () => clientId, clientSeen })
  const qinto = createClient(tag)

  qinto.consent(consentFrom(api.init.customerPrivacy))
  api.customerPrivacy.subscribe('visitorConsentCollected', (event) => qinto.consent(consentFrom(event.customerPrivacy)))

  const identify = identitySender(qinto.identify)
  if (api.init.data.customer) {
    identify(customerTraits(api.init.data.customer))
  }

  subscribeAll(analytics, qinto, identify, {
    readCart: () => api.browser.cookie.get('cart'),
    observe: (next) => {
      page = next
    }
  })
}
