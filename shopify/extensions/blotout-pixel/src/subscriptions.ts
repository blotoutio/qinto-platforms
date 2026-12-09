import type { CartLine, Checkout, Context, ProductVariant, SearchResult } from '@shopify/web-pixels-extension'

import type { QintoClient } from './client'
import type { Identify } from './identity'
import { cartLine, checkoutTotals, checkoutTraits, purchase, search, viewContent, withCartCheckout } from './mapping'
import type { Page } from './tag'
import { pageOf } from './tag'

type ShopifyEvent<T> = { clientId?: string; context: Context; data: T }

// Shopify types `subscribe` against a loose CustomEvent fallback; start.ts narrows it to this.
export type Analytics = { subscribe: <T>(name: string, callback: (event: ShopifyEvent<T>) => void) => unknown }

type PageAccess = { readCart: () => Promise<string>; observe: (page: Page) => void }

export const subscribeAll = (analytics: Analytics, qinto: QintoClient, identify: Identify, { readCart, observe }: PageAccess): void => {
  const on = <T>(name: string, handle: (data: T, origin: string, href: string) => void): void => {
    analytics.subscribe<T>(name, (event) => {
      try {
        const { location } = event.context.document
        observe(pageOf(event.context.document))
        handle(event.data, location.origin, location.href)
      } catch {
        // A malformed payload must never throw back into Shopify, and a production pixel may not log.
      }
    })
  }

  const checkoutStep = (name: string, event?: string): void => {
    on<{ checkout: Checkout }>(name, ({ checkout }, origin) => {
      identify(checkoutTraits(checkout))
      if (event) {
        qinto.track(event, checkoutTotals(checkout, origin))
      }
    })
  }

  on('page_viewed', () => qinto.track('PageView', {}))

  on<{ productVariant: ProductVariant }>('product_viewed', ({ productVariant }, origin) => {
    qinto.track('ViewContent', viewContent(productVariant, origin))
  })

  on<{ searchResult: SearchResult }>('search_submitted', ({ searchResult }, origin) => {
    qinto.track('Search', search(searchResult, origin))
  })

  const cart = (name: string, event: string): void => {
    on<{ cartLine: CartLine | null }>(name, (data, origin) => {
      const properties = cartLine(data.cartLine, origin)
      if (properties) {
        qinto.track(
          event,
          readCart().then(
            (cartToken) => withCartCheckout(properties, origin, cartToken),
            () => properties
          )
        )
      }
    })
  }
  cart('product_added_to_cart', 'AddToCart')
  cart('product_removed_from_cart', 'RemoveFromCart')

  on<{ checkout: Checkout }>('checkout_started', ({ checkout }, origin, href) => {
    identify(checkoutTraits(checkout))
    qinto.track('InitiateCheckout', { ...checkoutTotals(checkout, origin), checkoutUrl: href })
  })
  checkoutStep('checkout_contact_info_submitted')
  checkoutStep('checkout_address_info_submitted')
  checkoutStep('checkout_shipping_info_submitted', 'AddShippingInfo')
  checkoutStep('payment_info_submitted', 'AddPaymentInfo')

  on<{ checkout: Checkout }>('checkout_completed', ({ checkout }, origin) => {
    identify(checkoutTraits(checkout))
    if (checkout.email) {
      qinto.alias(checkout.email)
    }

    qinto.track('Purchase', purchase(checkout, origin))
  })
}
