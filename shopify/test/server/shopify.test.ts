import { GraphqlQueryError } from '@shopify/shopify-api'
import { describe, expect, it } from 'vitest'

import { adminQuery, ShopifyUserError } from '../../app/shopify/admin'
import { readPrimaryDomainUrl, suggestRootDomain } from '../../app/shopify/shop'
import { embedActivateUrl, readHeadCode, saveEmbedHost, saveHeadCode } from '../../app/shopify/theme-embed'
import { saveWebPixel } from '../../app/shopify/web-pixel'
import { fakeAdmin, happyAdmin } from './helpers'

const SETTINGS = { host: 'q.acme.com', rootDomain: 'acme.com', enabled: 'true' } as const

describe('adminQuery', () => {
  it('throws when Shopify returns no data', async () => {
    await expect(adminQuery(fakeAdmin({ BlotoutShopDomain: () => null }), 'query BlotoutShopDomain { x }')).rejects.toThrow('no data')
  })
})

const graphqlError = (code: string): GraphqlQueryError =>
  new GraphqlQueryError({ message: code, response: {}, body: { errors: { graphQLErrors: [{ message: code, extensions: { code } }] } } })

describe('saveWebPixel', () => {
  it('updates the existing pixel with string settings', async () => {
    const admin = happyAdmin()
    await saveWebPixel(admin, SETTINGS)

    expect(admin.calls.map((call) => call.operation)).toEqual(['BlotoutWebPixel', 'BlotoutWebPixelUpdate'])
    expect(admin.calls[1]?.variables).toEqual({ id: 'gid://shopify/WebPixel/1', webPixel: { settings: SETTINGS } })
  })

  it('creates the pixel when the app has none', async () => {
    const admin = happyAdmin({
      BlotoutWebPixel: () => {
        throw graphqlError('NOT_FOUND')
      },
      BlotoutWebPixelCreate: () => ({ webPixelCreate: { userErrors: [], webPixel: { id: 'gid://shopify/WebPixel/2' } } })
    })
    await saveWebPixel(admin, SETTINGS)

    expect(admin.calls.map((call) => call.operation)).toEqual(['BlotoutWebPixel', 'BlotoutWebPixelCreate'])
  })

  it('surfaces a lookup failure that is not a GraphQL error', async () => {
    const admin = happyAdmin({
      BlotoutWebPixel: () => {
        throw new Error('network down')
      }
    })

    await expect(saveWebPixel(admin, SETTINGS)).rejects.toThrow('network down')
  })

  it('surfaces any other lookup failure instead of creating a second pixel', async () => {
    const admin = happyAdmin({
      BlotoutWebPixel: () => {
        throw graphqlError('THROTTLED')
      }
    })

    await expect(saveWebPixel(admin, SETTINGS)).rejects.toThrow('THROTTLED')
    expect(admin.calls.map((call) => call.operation)).toEqual(['BlotoutWebPixel'])
  })

  it('creates the pixel when the lookup answers null', async () => {
    const admin = happyAdmin({
      BlotoutWebPixel: () => ({ webPixel: null }),
      BlotoutWebPixelCreate: () => ({ webPixelCreate: { userErrors: [{ message: 'Missing keys: host' }], webPixel: null } })
    })

    await expect(saveWebPixel(admin, SETTINGS)).rejects.toThrow(new ShopifyUserError('Missing keys: host'))
  })
})

describe('saveEmbedHost', () => {
  it('sets the app-owned host metafield', async () => {
    const admin = happyAdmin()
    await saveEmbedHost(admin, 'q.acme.com')

    expect(admin.calls[1]?.variables).toEqual({
      metafields: [
        {
          ownerId: 'gid://shopify/AppInstallation/9',
          namespace: 'blotout',
          key: 'host',
          type: 'single_line_text_field',
          value: 'q.acme.com'
        }
      ]
    })
  })

  it('sets the browser global next to the host when known', async () => {
    const admin = happyAdmin()
    await saveEmbedHost(admin, 'q.acme.com', 'acme')

    expect(admin.calls[1]?.variables).toMatchObject({
      metafields: [
        { key: 'host', value: 'q.acme.com' },
        { key: 'global', value: 'acme' }
      ]
    })
  })

  it('deletes it when there is no host, and surfaces refusals', async () => {
    const admin = happyAdmin({ BlotoutMetafieldsDelete: () => ({ metafieldsDelete: { userErrors: [{ message: 'nope' }] } }) })

    await expect(saveEmbedHost(admin, null)).rejects.toThrow('nope')
    expect(admin.calls[1]?.variables).toEqual({
      metafields: [
        { ownerId: 'gid://shopify/AppInstallation/9', namespace: 'blotout', key: 'host' },
        { ownerId: 'gid://shopify/AppInstallation/9', namespace: 'blotout', key: 'global' }
      ]
    })
  })
})

describe('head code', () => {
  it('reads the stored code, or nothing when there is none', async () => {
    const stored = happyAdmin({ BlotoutHeadCode: () => ({ currentAppInstallation: { metafield: { value: 'track()' } } }) })
    const empty = happyAdmin({ BlotoutHeadCode: () => ({ currentAppInstallation: { metafield: null } }) })

    await expect(readHeadCode(stored)).resolves.toBe('track()')
    await expect(readHeadCode(empty)).resolves.toBe('')
  })

  it('stores code as multi-line text and deletes it when empty', async () => {
    const admin = happyAdmin()
    await saveHeadCode(admin, 'track()')
    await saveHeadCode(admin, '')

    expect(admin.calls.map((call) => call.operation)).toEqual([
      'BlotoutAppInstallation',
      'BlotoutMetafieldsSet',
      'BlotoutAppInstallation',
      'BlotoutMetafieldsDelete'
    ])
    expect(admin.calls[1]?.variables).toEqual({
      metafields: [
        {
          ownerId: 'gid://shopify/AppInstallation/9',
          namespace: 'blotout',
          key: 'head_code',
          type: 'multi_line_text_field',
          value: 'track()'
        }
      ]
    })
    expect(admin.calls[3]?.variables).toEqual({
      metafields: [{ ownerId: 'gid://shopify/AppInstallation/9', namespace: 'blotout', key: 'head_code' }]
    })
  })
})

describe('embedActivateUrl', () => {
  it('deep-links to the theme editor with the embed ready', () => {
    expect(embedActivateUrl('key')).toBe('shopify://admin/themes/current/editor?context=apps&activateAppId=key/blotout-embed')
  })
})

describe('readPrimaryDomainUrl', () => {
  it('reads the primary domain', async () => {
    await expect(readPrimaryDomainUrl(happyAdmin())).resolves.toBe('https://shop.acme.com')
  })
})

describe('suggestRootDomain', () => {
  const hosts = (primary: string) =>
    happyAdmin({ BlotoutShopHosts: () => ({ shop: { myshopifyDomain: 'acme.myshopify.com', primaryDomain: { host: primary } } }) })

  it.each([
    ['www.acme.co.uk', 'acme.co.uk'],
    ['shop.acme.com.au', 'acme.com.au'],
    ['acme.com', 'acme.com'],
    ['acme.myshopify.com', null]
  ])('suggests %s as %s', async (primary, expected) => {
    await expect(suggestRootDomain(hosts(primary))).resolves.toBe(expected)
  })
})
