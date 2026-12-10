import { describe, expect, it, vi } from 'vitest'

import { startPixel } from '../src/start'
import type { PixelApi } from '../src/types'
import { fakeCookie, fakeWindow, line } from './fixtures'

type Handler = (event: unknown) => void

const GRANTED = { analyticsProcessingAllowed: true, marketingAllowed: true, preferencesProcessingAllowed: false, saleOfDataAllowed: true }
const PAGE = { url: 'https://shop.com/products/shirt' }
const ENABLED = { host: 'q.shop.com', rootDomain: 'shop.com', enabled: 'true' }

const setup = (settings: Record<string, unknown>, customer: PixelApi['init']['data']['customer'] = null, referrer = '') => {
  const w = fakeWindow()
  const handlers = new Map<string, Handler>()
  let onConsent: ((event: { customerPrivacy: typeof GRANTED }) => void) | undefined
  const api = {
    settings,
    analytics: { subscribe: vi.fn((name: string, handler: Handler) => handlers.set(name, handler)) },
    browser: { cookie: fakeCookie({ cart: 'abc123' }) },
    init: { customerPrivacy: GRANTED, context: { document: { location: { href: PAGE.url }, referrer } }, data: { customer } },
    customerPrivacy: {
      subscribe: vi.fn((_name: string, callback: typeof onConsent) => {
        onConsent = callback
      })
    }
  } as unknown as PixelApi
  startPixel(api, w.win)

  const emit = (name: string, event: unknown) => {
    handlers.get('all_events')?.(event)
    handlers.get(name)?.(event)
  }

  return { ...w, api, emit, consent: (privacy: typeof GRANTED) => onConsent?.({ customerPrivacy: privacy }) }
}

const pageContext = (win: Window) => (win as unknown as { qinto: { pageContext: () => unknown } }).qinto.pageContext()

describe('startPixel', () => {
  it.each([
    [{ ...ENABLED, enabled: 'false' }],
    [{ ...ENABLED, enabled: true }],
    [{ ...ENABLED, host: '  ' }],
    [{ rootDomain: 'shop.com', enabled: 'true' }],
    [{ host: 'q.shop.com', enabled: 'true' }],
    [{ ...ENABLED, rootDomain: 'shop.com; domain=evil.com' }],
    [{ ...ENABLED, host: 'q.shop.com:8443' }],
    [{ ...ENABLED, host: 'q.shop.com/path' }],
    [{ ...ENABLED, host: 'evil.com?q.shop.com' }],
    [{ ...ENABLED, host: 'evil.com#q.shop.com' }],
    [{ ...ENABLED, host: 'user@evil.com' }],
    [{ ...ENABLED, host: 'https://q.shop.com' }],
    [{ ...ENABLED, host: 'localhost' }],
    [{ ...ENABLED, host: '-q.shop.com' }],
    [{ ...ENABLED, host: 'q.10.0.0.12' }]
  ])('does nothing unless enabled with bare hostnames: %j', (settings) => {
    const { win, api } = setup(settings)

    expect('qinto' in win).toBe(false)
    expect(api.analytics.subscribe).not.toHaveBeenCalled()
    expect(api.customerPrivacy.subscribe).not.toHaveBeenCalled()
  })

  it('accepts a punycode top-level domain', () => {
    const { win } = setup({ ...ENABLED, host: 'q.xn--p1ai', rootDomain: 'xn--p1ai.xn--p1ai' })

    expect('qinto' in win).toBe(true)
  })

  it('loads q.js from the configured host and subscribes', async () => {
    const { scripts, api, emit } = setup({ host: ' Q.Shop.com ', rootDomain: 'Shop.com', enabled: 'true' })
    emit('page_viewed', {
      clientId: 'client-1',
      context: { document: { location: { href: PAGE.url, origin: 'https://shop.com' }, referrer: '' } }
    })

    await vi.waitFor(() => expect(scripts.map(({ src }) => src)).toEqual(['https://q.shop.com/q.js']))
    expect(api.analytics.subscribe).toHaveBeenCalledWith('page_viewed', expect.any(Function))
  })

  it('sends the initial consent and every change before anything else', async () => {
    const { drain, consent, emit } = setup(ENABLED)
    consent({ ...GRANTED, marketingAllowed: false })
    emit('page_viewed', { context: { document: { location: { href: PAGE.url, origin: 'https://shop.com' }, referrer: '' } } })

    expect(await drain()).toEqual([
      ['consent', [{ categories: { functional: false, analytics: true, marketing: true, salesOfData: true } }]],
      ['consent', [{ categories: { functional: false, analytics: true, marketing: false, salesOfData: true } }]],
      ['track', ['PageView', {}]]
    ])
  })

  it('names the page Shopify rendered, then the page of each event, with a real client id only', () => {
    const { win, emit } = setup(ENABLED, null, 'https://google.com/')
    expect(pageContext(win)).toMatchObject({ ...PAGE, referrer: 'https://google.com/', visitor: { fallbackId: undefined } })

    const location = { href: 'https://shop.com/cart', origin: 'https://shop.com' }
    emit('page_viewed', { clientId: '00000000-0000-0000-0000-000000000000', context: { document: { location, referrer: '' } } })
    expect(pageContext(win)).toEqual({
      url: 'https://shop.com/cart',
      visitor: { id: undefined, session: undefined, fallbackId: undefined }
    })

    emit('page_viewed', { clientId: 'client-1', context: { document: { location, referrer: '' } } })
    emit('page_viewed', { clientId: 'client-2', context: { document: { location, referrer: '' } } })
    expect(pageContext(win)).toMatchObject({ visitor: { fallbackId: 'client-1' } })
  })

  it('reads the cart cookie for the checkout URL', async () => {
    const { drain, emit } = setup(ENABLED)
    const location = { href: PAGE.url, origin: 'https://shop.com' }
    emit('product_added_to_cart', { context: { document: { location, referrer: '' } }, data: { cartLine: line(1) } })

    const sent = await drain()
    expect(sent.find(([name]) => name === 'track')).toEqual([
      'track',
      ['AddToCart', expect.objectContaining({ checkoutUrl: 'https://shop.com/checkouts/cn/abc123' })]
    ])
  })

  it('identifies a signed-in customer', async () => {
    const { drain } = setup(ENABLED, { id: 'gid://shopify/Customer/77', email: 'a@x.com', phone: null })

    const sent = await drain()
    expect(sent.find(([name]) => name === 'identify')).toEqual(['identify', [{ email: 'a@x.com', customer_id: '77' }]])
  })
})
