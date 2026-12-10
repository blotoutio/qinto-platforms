import { afterEach, describe, expect, it } from 'vitest'

import { ensureStoreOrigins, storeOrigins } from '../../app/services/store-origins.server'
import type { FetchStub } from './helpers'
import { json, SITE, stubFetch, TEAM } from './helpers'

const SITE_REF = { teamId: TEAM, domainId: SITE, rootDomain: 'acme.com' }
const ORIGINS = `/teams/${TEAM}/domains/${SITE}/origins`
let stub: FetchStub | undefined

afterEach(() => stub?.restore())

describe('storeOrigins', () => {
  it('lists the myshopify origin and the primary domain once each', () => {
    expect(storeOrigins('acme.myshopify.com', 'https://shop.example.com/')).toEqual([
      'https://acme.myshopify.com',
      'https://shop.example.com'
    ])
    expect(storeOrigins('acme.myshopify.com', 'https://acme.myshopify.com')).toEqual(['https://acme.myshopify.com'])
    expect(storeOrigins('acme.myshopify.com', null)).toEqual(['https://acme.myshopify.com'])
    expect(storeOrigins('bad host', 'http://[')).toEqual([])
  })
})

describe('ensureStoreOrigins', () => {
  it('appends what is missing, keeping the merchant’s entries', async () => {
    stub = stubFetch({
      [`GET ${ORIGINS}`]: () => json({ originCheck: true, allowedOrigins: ['https://mine.example'] }),
      [`PATCH ${ORIGINS}`]: (_request, body) => json(JSON.parse(body))
    })

    await ensureStoreOrigins('qoa', SITE_REF, ['https://acme.myshopify.com'])
    expect(JSON.parse(stub.calls[1]?.body ?? '')).toEqual({ allowedOrigins: ['https://mine.example', 'https://acme.myshopify.com'] })
  })

  const current = (allowedOrigins: string[], originCheck = true) => {
    stub = stubFetch({ [`GET ${ORIGINS}`]: () => json({ originCheck, allowedOrigins }) })
  }

  it('treats the root domain and its subdomains as covered', async () => {
    current(['https://acme.myshopify.com'])
    await ensureStoreOrigins('qoa', { ...SITE_REF, rootDomain: 'ACME.com' }, ['https://acme.myshopify.com', 'https://shop.acme.com'])
    expect(stub?.calls).toHaveLength(1)
  })

  it('leaves a full list for Qinto to refuse', async () => {
    stub = stubFetch({
      [`GET ${ORIGINS}`]: () =>
        json({ originCheck: true, allowedOrigins: Array.from({ length: 20 }, (_, index) => `https://${index}.example`) }),
      [`PATCH ${ORIGINS}`]: () => json({ error: 'invalid_input' }, 400)
    })
    await expect(ensureStoreOrigins('qoa', { ...SITE_REF, rootDomain: '' }, ['https://acme.com'])).rejects.toThrow()
  })

  it('writes nothing when the origin check is off', async () => {
    current([], false)
    await ensureStoreOrigins('qoa', SITE_REF, ['https://acme.myshopify.com'])
    expect(stub?.calls).toHaveLength(1)
  })
})
