import type {
  CartLine,
  Checkout,
  Customer,
  DiscountApplication,
  MoneyV2,
  ProductVariant,
  SearchResult
} from '@shopify/web-pixels-extension'

export type Properties = Record<string, unknown>
export type Traits = Record<string, string>

export type Content = {
  id: string
  quantity: number
  value: number
  variantId?: string
  sku?: string
  title?: string
  brand?: string
  category?: string
  image?: string
  url?: string
  type: 'product'
}

const compact = <T extends Record<string, unknown>>(input: T): Properties =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined && value !== null && value !== ''))

const amount = (money: MoneyV2 | null | undefined): number => Number(money?.amount) || 0

const imageUrl = (src: string | null | undefined): string | undefined => {
  if (!src) {
    return undefined
  }

  const absolute = src.startsWith('//') ? `https:${src}` : src.startsWith('http') ? src : `https://${src}`

  return absolute.replace(/_\d+x\d+\.(jpg|jpeg|png|webp)/g, '.$1')
}

const titleOf = (variant: ProductVariant): string | undefined => {
  const product = variant.product.title
  if (!product) {
    return variant.title || undefined
  }

  return variant.title ? `${product} - ${variant.title}` : product
}

const contentOf = (variant: ProductVariant, quantity: number, origin: string, unitPrice = amount(variant.price)): Content => ({
  id: variant.product.id || variant.id || '',
  quantity,
  value: unitPrice,
  ...compact({
    variantId: variant.id,
    sku: variant.sku,
    title: titleOf(variant),
    brand: variant.product.vendor,
    category: variant.product.type,
    image: imageUrl(variant.image?.src),
    url: variant.product.url ? `${origin}${variant.product.url}` : undefined
  }),
  type: 'product'
})

export const viewContent = (variant: ProductVariant, origin: string): Properties => ({
  currency: variant.price.currencyCode,
  value: amount(variant.price),
  contents: [contentOf(variant, 1, origin)]
})

export const search = (result: SearchResult | null | undefined, origin: string): Properties =>
  compact({
    search: result?.query,
    contents: (result?.productVariants ?? []).map((variant) => contentOf(variant, 1, origin))
  })

// A removal arrives with a negative quantity; it is reported as one unit removed, like the Qinto guide.
export const cartLine = (line: CartLine | null | undefined, origin: string): Properties | null => {
  if (!(line?.merchandise?.price?.amount && line.cost?.totalAmount?.amount)) {
    return null
  }

  const removed = line.quantity < 0

  return {
    currency: line.cost.totalAmount.currencyCode,
    value: removed ? amount(line.merchandise.price) : amount(line.cost.totalAmount),
    contents: [contentOf(line.merchandise, removed ? 1 : line.quantity, origin)]
  }
}

const checkoutContents = (checkout: Checkout, origin: string): Content[] =>
  checkout.lineItems.map((line) => {
    const unitPrice = line.finalLinePrice && line.quantity ? amount(line.finalLinePrice) / line.quantity : amount(line.variant?.price)
    if (!line.variant) {
      return { id: line.id ?? '', quantity: line.quantity, value: unitPrice, ...compact({ title: line.title }), type: 'product' }
    }

    return contentOf(line.variant, line.quantity, origin, unitPrice)
  })

export const withCartCheckout = (properties: Properties, origin: string, cart: string): Properties =>
  cart ? { ...properties, checkoutUrl: `${origin}/checkouts/cn/${cart.replace(/"/g, '')}` } : properties

export const checkoutTotals = (checkout: Checkout, origin: string): Properties =>
  compact({
    currency: checkout.totalPrice?.currencyCode ?? checkout.currencyCode,
    value: amount(checkout.totalPrice),
    contents: checkoutContents(checkout, origin)
  })

const discountOf = (discount: DiscountApplication): Properties => {
  const { value } = discount

  return 'percentage' in value
    ? { code: discount.title, type: 'PERCENTAGE', value: String(value.percentage) }
    : { code: discount.title, type: 'FLAT', value: String(value.amount) }
}

const gidTail = (id: string | null | undefined): string | undefined => id?.replace(/^gid:\/\/shopify\/\w+\//, '') || undefined

export const purchase = (checkout: Checkout, origin: string): Properties => {
  const totals = checkoutTotals(checkout, origin)

  return compact({
    ...totals,
    orderId: gidTail(checkout.order?.id),
    grossValue: totals['value'],
    taxCost: amount(checkout.totalTax),
    shippingCost: amount(checkout.shippingLine?.price),
    discounts: checkout.discountApplications.map(discountOf),
    isNewCustomer: checkout.order?.customer?.isFirstOrder
  })
}

export const customerTraits = (customer: Partial<Customer>): Traits =>
  compact({ email: customer.email, phone: customer.phone, customer_id: gidTail(customer.id) }) as Traits

// An empty trait would clear the stored one, so only filled fields go.
export const checkoutTraits = (checkout: Checkout): Traits => {
  const shipping = checkout.shippingAddress
  const billing = checkout.billingAddress

  return compact({
    email: checkout.email,
    phone: checkout.phone || shipping?.phone,
    first_name: billing?.firstName || shipping?.firstName,
    last_name: billing?.lastName || shipping?.lastName,
    city: shipping?.city,
    state: shipping?.provinceCode,
    country: shipping?.countryCode,
    postal_code: shipping?.zip,
    customer_id: gidTail(checkout.order?.customer?.id)
  }) as Traits
}
