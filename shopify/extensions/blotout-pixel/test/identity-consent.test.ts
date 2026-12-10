import { describe, expect, it, vi } from 'vitest'

import { consentFrom } from '../src/consent'
import { identitySender } from '../src/identity'

describe('consentFrom', () => {
  it('maps Shopify permissions to Qinto categories', () => {
    expect(
      consentFrom({
        analyticsProcessingAllowed: true,
        marketingAllowed: false,
        preferencesProcessingAllowed: true,
        saleOfDataAllowed: false
      })
    ).toEqual({ functional: true, analytics: true, marketing: false, salesOfData: false })
  })
})

describe('identitySender', () => {
  it('sends only traits that add something', () => {
    const send = vi.fn()
    const identify = identitySender(send)

    expect(identify({})).toBe(false)
    expect(identify({ email: 'a@x.com' })).toBe(true)
    expect(identify({ email: 'a@x.com' })).toBe(false)
    expect(identify({ email: 'a@x.com', phone: '+1' })).toBe(true)
    expect(send.mock.calls).toEqual([[{ email: 'a@x.com' }], [{ email: 'a@x.com', phone: '+1' }]])
  })
})
