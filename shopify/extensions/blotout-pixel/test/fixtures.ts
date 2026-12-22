import type { CartLine, Checkout, ProductVariant } from '@shopify/web-pixels-extension'
import { vi } from 'vitest'

export const ORIGIN = 'https://shop.example.com'

export const variant = (overrides: Partial<ProductVariant> = {}): ProductVariant => ({
  id: '111',
  image: { src: '//cdn.shopify.com/files/shirt_100x100.jpg' },
  price: { amount: 25, currencyCode: 'NZD' },
  product: { id: '999', title: 'Shirt', type: 'Tops', untranslatedTitle: 'Shirt', url: '/products/shirt', vendor: 'Acme' },
  sku: 'SH-M',
  title: 'M',
  untranslatedTitle: 'M',
  ...overrides
})

export const line = (quantity: number): CartLine => ({
  cost: { totalAmount: { amount: 25 * Math.abs(quantity), currencyCode: 'NZD' } },
  merchandise: variant(),
  quantity
})

const address = {
  address1: '1 Queen St',
  address2: null,
  city: 'Auckland',
  country: 'New Zealand',
  countryCode: 'NZ',
  firstName: 'Ada',
  lastName: 'Lovelace',
  phone: '+6421000000',
  province: 'Auckland',
  provinceCode: 'AUK',
  zip: '1010'
}

export const checkout = (overrides: Partial<Checkout> = {}): Checkout =>
  ({
    attributes: [],
    billingAddress: null,
    buyerAcceptsEmailMarketing: false,
    buyerAcceptsSmsMarketing: false,
    currencyCode: 'NZD',
    delivery: null,
    discountApplications: [],
    discountsAmount: null,
    email: 'Ada@Example.com',
    lineItems: [
      {
        discountAllocations: [],
        finalLinePrice: { amount: 40, currencyCode: 'NZD' },
        id: 'line-1',
        properties: [],
        quantity: 2,
        sellingPlanAllocation: null,
        title: 'Shirt',
        variant: variant()
      }
    ],
    localization: { country: { isoCode: 'NZ' }, language: { isoCode: 'en' }, market: { handle: 'nz', id: '1' } },
    order: { id: 'gid://shopify/OrderIdentity/5001', customer: { id: 'gid://shopify/Customer/77', isFirstOrder: true } },
    phone: null,
    shippingAddress: address,
    shippingLine: { price: { amount: 5, currencyCode: 'NZD' } },
    smsMarketingPhone: null,
    subtotalPrice: { amount: 40, currencyCode: 'NZD' },
    token: 'tok',
    totalPrice: { amount: 45, currencyCode: 'NZD' },
    totalTax: { amount: 6, currencyCode: 'NZD' },
    transactions: [],
    ...overrides
  }) as Checkout

type Queued = [string, unknown[], (value: unknown) => void, (reason: unknown) => void]

// A stand-in for the pixel frame's window: records the scripts it is given and dispatches qinto:connect.
export const fakeWindow = () => {
  const scripts: { src: string; async: boolean; dataset: Record<string, string> }[] = []
  const win = Object.assign(new EventTarget(), {
    document: {
      createElement: () => ({ src: '', async: false, dataset: {} }),
      head: { appendChild: (script: (typeof scripts)[number]) => scripts.push(script) }
    }
  }) as unknown as Window
  const queue = (): Queued[] => (win as unknown as { qinto: { q: Queued[] } }).qinto.q
  // Resolves every queued call, including ones queued by earlier resolutions, until two turns pass with nothing new.
  const drain = async (): Promise<[string, unknown[]][]> => {
    const done: [string, unknown[]][] = []
    for (let quiet = 0; quiet < 2; ) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      const pending = queue().splice(0)
      quiet = pending.length ? 0 : quiet + 1
      for (const [name, args, resolve] of pending) {
        done.push([name, args])
        resolve(undefined)
      }
    }
    return done
  }
  const connect = (detail: unknown) => win.dispatchEvent(new CustomEvent('qinto:connect', { detail }))

  return { win, scripts, queue, drain, connect }
}

export const fakeCookie = (jar: Record<string, string> = {}) => ({
  get: vi.fn(async (name?: string) => jar[name ?? ''] ?? ''),
  set: vi.fn(async (_value: string) => '')
})
