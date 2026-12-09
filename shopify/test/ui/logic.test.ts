import { describe, expect, it } from 'vitest'

import { parseIntent, toFormFields } from '../../app/components/intent'
import { errorMessage } from '../../app/components/messages'
import { nextStep } from '../../app/components/setup-steps'
import { timeAgo } from '../../app/components/time-ago'
import type { Intent } from '../../app/services/dashboard.types'
import * as fixtures from './fixtures'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value)
  }
  return data
}

describe('parseIntent', () => {
  const intents: Intent[] = [
    { intent: 'connect' },
    { intent: 'refresh' },
    { intent: 'changeSite' },
    { intent: 'disconnect' },
    { intent: 'team', teamId: 't1' },
    { intent: 'select', teamId: 't1', domainId: 'd1' },
    { intent: 'createSite', teamId: 't1', rootDomain: 'acme.com' },
    { intent: 'destination', target: 'development_url' },
    { intent: 'tracking', enabled: false },
    { intent: 'tracking', enabled: true }
  ]

  it.each(intents)('round-trips %o', (intent) => {
    expect(parseIntent(form(toFormFields(intent)))).toEqual(intent)
  })

  it.each([
    {},
    { intent: 'nope' },
    { intent: 'toString' },
    { intent: 'team' },
    { intent: 'select', teamId: 't1' },
    { intent: 'createSite', teamId: 't1', rootDomain: '  ' },
    { intent: 'destination', target: 'elsewhere' },
    { intent: 'tracking', enabled: 'yes' }
  ])('rejects %o', (fields) => {
    expect(parseIntent(form(fields))).toBeNull()
  })
})

describe('nextStep', () => {
  it('puts a tracking error first', () => {
    const state = { ...fixtures.ready, tracking: { pixelOn: true, pushedAt: null, error: 'Shopify refused the pixel' } }
    expect(nextStep(state, false)).toMatchObject({ heading: 'Tracking needs attention', tone: 'critical' })
  })

  it('asks to turn tracking on', () => {
    const state = { ...fixtures.ready, tracking: { pixelOn: false, pushedAt: null, error: null } }
    expect(nextStep(state, false).action).toEqual({ label: 'Turn on tracking', intent: { intent: 'tracking', enabled: true } })
  })

  it('asks for DNS records before the app embed', () => {
    expect(nextStep(fixtures.dnsMissing, false).heading).toBe('Add your DNS records')
  })

  it('asks for the app embed in the top window', () => {
    expect(nextStep(fixtures.ready, false).action).toEqual({
      label: 'Turn on app embed',
      href: fixtures.ready.embed.activateUrl,
      target: '_top'
    })
  })

  it('suggests the own domain while on the test address', () => {
    const state = { ...fixtures.ready, destination: { ...fixtures.ready.destination, current: 'development_url' as const } }
    expect(nextStep(state, true).action).toMatchObject({ intent: { intent: 'destination', target: 'domain' } })
  })

  it('is live when nothing is left', () => {
    expect(nextStep(fixtures.ready, true)).toEqual({ heading: 'Live', body: 'Tracking is on.', tone: 'success' })
  })
})

describe('timeAgo', () => {
  const now = Date.parse('2026-12-08T12:00:00Z')

  it.each([
    ['2026-12-08T11:59:50Z', 'now'],
    ['2026-12-08T11:58:00Z', '2 minutes ago'],
    ['2026-12-08T09:00:00Z', '3 hours ago'],
    ['2026-12-06T12:00:00Z', '2 days ago']
  ])('%s → %s', (iso, text) => {
    expect(timeAgo(iso, now)).toBe(text)
  })
})

describe('errorMessage', () => {
  it.each([
    'not_connected',
    'reconnect',
    'invalid_request',
    'invalid_domain',
    'invalid_host',
    'not_deployed',
    'no_site',
    'no_development_url',
    'qinto_unavailable',
    'already_exists',
    'unauthenticated',
    'forbidden',
    'not_found',
    'host_not_ready',
    'shopify_rejected',
    'shopify_unavailable',
    'settings_unavailable'
  ])('has a sentence for %s', (code) => {
    expect(errorMessage(code)).not.toBe('Something went wrong. Try again.')
    expect(errorMessage(code)).not.toContain('_')
  })

  it('falls back for unknown codes', () => {
    expect(errorMessage('teapot')).toBe('Something went wrong. Try again.')
  })
})
