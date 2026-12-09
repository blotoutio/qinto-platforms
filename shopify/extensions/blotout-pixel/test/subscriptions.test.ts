import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { QintoClient } from '../src/client'
import { identitySender } from '../src/identity'
import type { Analytics } from '../src/subscriptions'
import { subscribeAll } from '../src/subscriptions'
import { checkout, line, ORIGIN, variant } from './fixtures'

type ShopifyEvent<T> = Parameters<Parameters<Analytics['subscribe']>[1]>[0] & { data: T }

const CLIENT = 'b2c4a7c1-0000-4000-8000-000000000001'

const setup = (readCart: () => Promise<string> = async () => '"tok1"') => {
  const handlers = new Map<string, (event: ShopifyEvent<unknown>) => void>()
  const analytics: Analytics = {
    subscribe: (name, callback) => handlers.set(name, callback as (event: ShopifyEvent<unknown>) => void)
  }
  const qinto = { track: vi.fn(), identify: vi.fn(), alias: vi.fn(), consent: vi.fn() } satisfies QintoClient
  const observe = vi.fn()
  subscribeAll(analytics, qinto, identitySender(qinto.identify), { readCart, observe })

  const emit = (name: string, data: unknown, overrides: Partial<ShopifyEvent<unknown>> = {}): void => {
    const location = { href: `${ORIGIN}/products/shirt`, origin: ORIGIN }
    handlers.get(name)?.({
      clientId: CLIENT,
      context: { document: { location, referrer: '' } },
      data,
      ...overrides
    } as ShopifyEvent<unknown>)
  }

  return { handlers, qinto, observe, emit }
}

describe('subscribeAll', () => {
  let s: ReturnType<typeof setup>
  beforeEach(() => {
    s = setup()
  })

  it('subscribes to the standard events only', () => {
    expect([...s.handlers.keys()].sort()).toEqual(
      [
        'checkout_address_info_submitted',
        'checkout_completed',
        'checkout_contact_info_submitted',
        'checkout_shipping_info_submitted',
        'checkout_started',
        'page_viewed',
        'payment_info_submitted',
        'product_added_to_cart',
        'product_removed_from_cart',
        'product_viewed',
        'search_submitted'
      ].sort()
    )
  })

  it('reports the page with every event', () => {
    s.emit('page_viewed', {}, {
      context: { document: { location: { href: `${ORIGIN}/`, origin: ORIGIN }, referrer: 'https://google.com/' } }
    } as never)
    s.emit('page_viewed', {})

    expect(s.observe.mock.calls).toEqual([[{ url: `${ORIGIN}/`, referrer: 'https://google.com/' }], [{ url: `${ORIGIN}/products/shirt` }]])
    expect(s.qinto.track).toHaveBeenCalledWith('PageView', {})
  })

  it('maps storefront events', () => {
    s.emit('product_viewed', { productVariant: variant() })
    s.emit('search_submitted', { searchResult: { query: 'shirt', productVariants: [] } })
    s.emit('product_added_to_cart', { cartLine: line(1) })
    s.emit('product_removed_from_cart', { cartLine: line(-1) })
    s.emit('product_added_to_cart', { cartLine: null })

    expect(s.qinto.track.mock.calls.map(([name]) => name)).toEqual(['ViewContent', 'Search', 'AddToCart', 'RemoveFromCart'])
  })

  it('adds the cart checkout URL to cart events when the cart cookie is readable', async () => {
    s.emit('product_added_to_cart', { cartLine: line(1) })
    await expect(s.qinto.track.mock.calls[0]?.[1]).resolves.toMatchObject({ checkoutUrl: `${ORIGIN}/checkouts/cn/tok1` })

    const failing = setup(() => Promise.reject(new Error('blocked')))
    failing.emit('product_removed_from_cart', { cartLine: line(-1) })
    await expect(failing.qinto.track.mock.calls[0]?.[1]).resolves.not.toHaveProperty('checkoutUrl')
  })

  it('identifies on each checkout step and tracks the steps with a Qinto event', () => {
    s.emit('checkout_started', { checkout: checkout() })
    s.emit('checkout_contact_info_submitted', { checkout: checkout({ phone: '+15550000' }) })
    s.emit('checkout_address_info_submitted', { checkout: checkout({ phone: '+15550000' }) })
    s.emit('checkout_shipping_info_submitted', { checkout: checkout() })
    s.emit('payment_info_submitted', { checkout: checkout() })

    expect(s.qinto.track.mock.calls.map(([name]) => name)).toEqual(['InitiateCheckout', 'AddShippingInfo', 'AddPaymentInfo'])
    expect(s.qinto.track.mock.calls[0]?.[1]).toMatchObject({ checkoutUrl: `${ORIGIN}/products/shirt` })
    expect(s.qinto.identify).toHaveBeenCalledTimes(3)
  })

  it('identifies, aliases the email, then tracks Purchase with the order id', () => {
    s.emit('checkout_completed', { checkout: checkout() })

    expect(s.qinto.identify).toHaveBeenCalledOnce()
    expect(s.qinto.alias).toHaveBeenCalledWith('Ada@Example.com')
    expect(s.qinto.track).toHaveBeenCalledWith('Purchase', expect.objectContaining({ orderId: '5001', value: 45 }))
  })

  it('still records a Purchase without an email or order id', () => {
    s.emit('checkout_completed', { checkout: checkout({ email: null, order: null }) })

    expect(s.qinto.alias).not.toHaveBeenCalled()
    expect(s.qinto.track).toHaveBeenCalledWith('Purchase', expect.not.objectContaining({ orderId: expect.anything() }))
  })

  it('never throws at Shopify on a malformed payload', () => {
    expect(() => s.emit('product_viewed', {})).not.toThrow()
    expect(s.qinto.track).not.toHaveBeenCalled()
  })
})
