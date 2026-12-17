import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'

import { ConfigError, isQintoId, readQintoConfig, siteSettingsUrl } from '../../app/qinto/config'
import { SITE, TEAM } from './helpers'

describe('readQintoConfig', () => {
  it('reads the bindings', () => {
    expect(readQintoConfig({ ...env, QINTO_DEV_CALLBACK_ORIGIN: undefined })).toMatchObject({
      apiOrigin: 'https://api.qinto.test',
      clientId: 'qc_test'
    })
  })

  it('names what is missing', () => {
    expect(() => readQintoConfig({ ...env, QINTO_CLIENT_SECRET: '' })).toThrow('missing configuration: clientSecret')
  })

  it('accepts only an http loopback dev callback', () => {
    expect(readQintoConfig({ ...env, QINTO_DEV_CALLBACK_ORIGIN: 'http://localhost:3000/x' }).devCallbackOrigin).toBe(
      'http://localhost:3000'
    )
    expect(readQintoConfig({ ...env, QINTO_DEV_CALLBACK_ORIGIN: '' }).devCallbackOrigin).toBeUndefined()
    expect(() => readQintoConfig({ ...env, QINTO_DEV_CALLBACK_ORIGIN: 'https://evil.example' })).toThrow(ConfigError)
    expect(() => readQintoConfig({ ...env, QINTO_DEV_CALLBACK_ORIGIN: 'not a url' })).toThrow(ConfigError)
  })
})

describe('ids and links', () => {
  it('accepts UUIDs only', () => {
    expect(isQintoId(TEAM)).toBe(true)
    expect(isQintoId('x/../../me')).toBe(false)
    expect(isQintoId(1)).toBe(false)
  })

  it('deep-links to the site settings in Qinto', () => {
    expect(siteSettingsUrl(TEAM, SITE)).toBe(`https://portal.qinto.test/team/${TEAM}/domain/${SITE}/settings/general`)
  })
})
