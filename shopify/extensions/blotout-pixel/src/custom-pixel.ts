import type { PixelApi } from './start'
import { startPixel } from './start'

declare const analytics: PixelApi['analytics']
declare const browser: PixelApi['browser']
declare const init: PixelApi['init']
declare const api: Pick<PixelApi, 'customerPrivacy'>
declare const __HOST__: string
declare const __ROOT_DOMAIN__: string

startPixel(
  {
    settings: { host: __HOST__, rootDomain: __ROOT_DOMAIN__, enabled: 'true' },
    analytics,
    browser,
    init,
    customerPrivacy: api.customerPrivacy
  },
  window
)
