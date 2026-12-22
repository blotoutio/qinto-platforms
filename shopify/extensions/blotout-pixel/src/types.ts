import type { Context, CustomerPrivacyPayload, ExtensionApi } from '@shopify/web-pixels-extension'

export type Page = { url: string; referrer?: string }

export type Qinto = Record<'track' | 'identify' | 'alias' | 'consent', (...args: unknown[]) => Promise<unknown>>

export type Call = [string, unknown[], (value: unknown) => void, (reason: unknown) => void]

export type Holder = Record<string, unknown> & { q: Call[] }

export type Connect = CustomEvent<{ anonId?: unknown; session?: { id?: unknown; startedAt?: unknown } } | null>

export type TagOptions = {
  host: string
  rootDomain: string
  cookie: ExtensionApi['browser']['cookie']
  win: Window
  page: () => Page
  clientId: () => string | undefined
  clientSeen: Promise<void>
}

export type ShopifyEvent<T> = { clientId?: string; context: Context; data: T }

// Shopify types `subscribe` against a loose CustomEvent fallback; start.ts narrows it to this.
export type Analytics = { subscribe: <T>(name: string, callback: (event: ShopifyEvent<T>) => void) => unknown }

export type PageAccess = { readCart: () => Promise<string>; observe: (page: Page) => void }

export type PixelApi = Pick<ExtensionApi, 'settings' | 'analytics' | 'browser' | 'init' | 'customerPrivacy'>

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

export type Identify = (traits: Traits) => boolean

export type Privacy = CustomerPrivacyPayload['customerPrivacy']

export type ConsentCategories = {
  functional: boolean
  analytics: boolean
  marketing: boolean
  salesOfData: boolean
}

export type QintoClient = {
  track: (event: string, properties: Properties | Promise<Properties>) => void
  identify: (traits: Traits) => void
  alias: (id: string) => void
  consent: (categories: ConsentCategories) => void
}
