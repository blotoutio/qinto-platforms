import type { CartLine } from '@shopify/web-pixels-extension'
import { describe, expect, it } from 'vitest'

import { cartLine, checkoutTotals, checkoutTraits, purchase, search, viewContent, withCartCheckout } from '../src/mapping'
import { checkout, line, ORIGIN, variant } from './fixtures'

const shirt = {
  id: '999',
  quantity: 1,
  value: 25,
  variantId: '111',
  sku: 'SH-M',
  title: 'Shirt - M',
  brand: 'Acme',
  category: 'Tops',
  image: 'https://cdn.shopify.com/files/shirt.jpg',
  url: `${ORIGIN}/products/shirt`,
  type: 'product'
}

const contentOf = (v: ReturnType<typeof variant>) => (viewContent(v, ORIGIN)['contents'] as Record<string, unknown>[])[0]

describe('product images', () => {
  it('are absolute and at the original size', () => {
    const image = (src: string | null) => contentOf(variant({ image: { src } }))?.['image']

    expect(image('//cdn.shopify.com/a_100x100.png')).toBe('https://cdn.shopify.com/a.png')
    expect(image('cdn.shopify.com/a.webp')).toBe('https://cdn.shopify.com/a.webp')
    expect(image('https://cdn.shopify.com/a.jpg')).toBe('https://cdn.shopify.com/a.jpg')
    expect(image(null)).toBeUndefined()
  })
})

describe('content lines', () => {
  it('drop what Shopify left empty and fall back to the variant id and title', () => {
    const bare = variant({
      id: '111',
      image: null,
      sku: null,
      product: { id: null, title: '', type: null, untranslatedTitle: null, url: null, vendor: '' }
    })

    expect(contentOf(bare)).toEqual({ id: '111', quantity: 1, value: 25, variantId: '111', title: 'M', type: 'product' })
    expect(contentOf(variant({ id: null, title: null, product: { ...bare.product } }))?.['id']).toBe('')
  })

  it('use the product title alone for a default variant', () => {
    expect(contentOf(variant({ title: null }))?.['title']).toBe('Shirt')
  })
})

describe('events', () => {
  it('ViewContent carries one unit', () => {
    expect(viewContent(variant(), ORIGIN)).toEqual({ currency: 'NZD', value: 25, contents: [shirt] })
  })

  it('Search carries the query and the results', () => {
    expect(search({ query: 'shirt', productVariants: [variant()] }, ORIGIN)).toEqual({ search: 'shirt', contents: [shirt] })
    expect(search(null, ORIGIN)).toEqual({ contents: [] })
  })

  it('AddToCart carries the line total; RemoveFromCart one unit', () => {
    expect(cartLine(line(2), ORIGIN)).toEqual({ currency: 'NZD', value: 50, contents: [{ ...shirt, quantity: 2 }] })
    expect(cartLine(line(-3), ORIGIN)).toEqual({ currency: 'NZD', value: 25, contents: [shirt] })
  })

  it('cart events link to the checkout when the cart token is known', () => {
    expect(withCartCheckout({ value: 1 }, ORIGIN, '"tok"')).toEqual({ value: 1, checkoutUrl: `${ORIGIN}/checkouts/cn/tok` })
    expect(withCartCheckout({ value: 1 }, ORIGIN, '')).toEqual({ value: 1 })
  })

  it('skips a cart line without prices', () => {
    expect(cartLine(null, ORIGIN)).toBeNull()
    expect(cartLine({ ...line(1), cost: {} } as CartLine, ORIGIN)).toBeNull()
  })

  it('keeps a free cart line', () => {
    const free = {
      ...line(1),
      cost: { totalAmount: { amount: 0, currencyCode: 'NZD' } },
      merchandise: { ...variant(), price: { amount: 0, currencyCode: 'NZD' } }
    }
    expect(cartLine(free, ORIGIN)).toEqual({ currency: 'NZD', value: 0, contents: [{ ...shirt, value: 0 }] })
  })

  it('checkout lines use the final unit price', () => {
    expect(checkoutTotals(checkout(), ORIGIN)).toEqual({ currency: 'NZD', value: 45, contents: [{ ...shirt, quantity: 2, value: 20 }] })
  })

  it('checkout lines without a variant or a final price still go', () => {
    const items = checkout().lineItems.map((item) => ({ ...item, variant: null, title: null, id: null }))
    expect(checkoutTotals(checkout({ lineItems: items, totalPrice: null }), ORIGIN)).toEqual({
      currency: 'NZD',
      value: 0,
      contents: [{ id: '', quantity: 2, value: 20, type: 'product' }]
    })

    const unpriced = checkout().lineItems.map((item) => ({ ...item, quantity: 0 }))
    expect(checkoutTotals(checkout({ lineItems: unpriced }), ORIGIN)['contents']).toEqual([{ ...shirt, quantity: 0 }])

    const noVariant = checkout().lineItems.map((item) => ({ ...item, quantity: 0, variant: null }))
    expect(checkoutTotals(checkout({ lineItems: noVariant }), ORIGIN)['contents']).toEqual([
      { id: 'line-1', quantity: 0, value: 0, title: 'Shirt', type: 'product' }
    ])
  })

  it('Purchase carries the order id, costs, discounts and new-customer flag', () => {
    const discounts = [
      {
        allocationMethod: 'ACROSS',
        targetSelection: 'ALL',
        targetType: 'LINE_ITEM',
        title: 'OFF10',
        type: 'DISCOUNT_CODE',
        value: { percentage: 10 }
      },
      {
        allocationMethod: 'ACROSS',
        targetSelection: 'ALL',
        targetType: 'LINE_ITEM',
        title: 'FIVE',
        type: 'DISCOUNT_CODE',
        value: { amount: 5, currencyCode: 'NZD' }
      }
    ]

    expect(purchase(checkout({ discountApplications: discounts }), ORIGIN)).toEqual({
      currency: 'NZD',
      value: 45,
      contents: [{ ...shirt, quantity: 2, value: 20 }],
      orderId: '5001',
      grossValue: 45,
      taxCost: 6,
      shippingCost: 5,
      discounts: [
        { code: 'OFF10', type: 'PERCENTAGE', value: '10' },
        { code: 'FIVE', type: 'FLAT', value: '5' }
      ],
      isNewCustomer: true
    })
  })

  it('Purchase without an order or shipping line', () => {
    const properties = purchase(checkout({ order: null, shippingLine: null }), ORIGIN)
    expect(properties['orderId']).toBeUndefined()
    expect(properties['shippingCost']).toBe(0)
    expect(properties).not.toHaveProperty('isNewCustomer')
    expect(purchase(checkout({ order: { id: null, customer: null } }), ORIGIN)).not.toHaveProperty('orderId')
  })
})

describe('checkoutTraits', () => {
  it('takes the buyer from the checkout and the shipping address', () => {
    expect(checkoutTraits(checkout())).toEqual({
      email: 'Ada@Example.com',
      phone: '+6421000000',
      first_name: 'Ada',
      last_name: 'Lovelace',
      city: 'Auckland',
      state: 'AUK',
      country: 'NZ',
      postal_code: '1010',
      customer_id: '77'
    })
  })

  it('prefers the checkout phone and the billing name', () => {
    const billing = { ...checkout().shippingAddress, firstName: 'Augusta', lastName: 'King' } as NonNullable<
      ReturnType<typeof checkout>['billingAddress']
    >
    const traits = checkoutTraits(checkout({ phone: '+15550000', billingAddress: billing }))
    expect(traits).toMatchObject({ phone: '+15550000', first_name: 'Augusta', last_name: 'King' })
  })

  it('sends nothing Shopify left empty', () => {
    expect(checkoutTraits(checkout({ email: null, shippingAddress: null, order: null }))).toEqual({})
  })
})
