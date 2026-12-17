import { describe, expect, it, vi } from 'vitest'

import { createClient } from '../src/client'
import type { Qinto } from '../src/types'

const fakeQinto = (fail: string[] = []) => {
  const calls: [string, unknown[]][] = []
  const method =
    (name: string) =>
    async (...args: unknown[]) => {
      calls.push([name, args])
      if (fail.includes(name)) {
        throw new Error('timeout')
      }
    }
  const qinto: Qinto = { track: method('track'), identify: method('identify'), alias: method('alias'), consent: method('consent') }

  return { qinto, calls }
}

describe('createClient', () => {
  it('sends each call after the one before it, in call order', async () => {
    const { qinto, calls } = fakeQinto()
    const client = createClient(qinto)

    client.consent({ functional: false, analytics: true, marketing: true, salesOfData: true })
    client.track('AddToCart', new Promise((resolve) => setTimeout(() => resolve({ value: 1 }), 5)))
    client.identify({ email: 'a@x.com' })
    client.alias('a@x.com')

    await vi.waitFor(() => expect(calls).toHaveLength(4))
    expect(calls).toEqual([
      ['consent', [{ categories: { functional: false, analytics: true, marketing: true, salesOfData: true } }]],
      ['track', ['AddToCart', { value: 1 }]],
      ['identify', [{ email: 'a@x.com' }]],
      ['alias', ['a@x.com']]
    ])
  })

  it('keeps going after a failed call or unreadable properties', async () => {
    const { qinto, calls } = fakeQinto(['alias'])
    const client = createClient(qinto)

    client.alias('a@x.com')
    client.track('Lost', Promise.reject(new Error('cookie')))
    client.identify({ email: 'a@x.com' })

    await vi.waitFor(() => expect(calls.map(([name]) => name)).toEqual(['alias', 'identify']))
  })

  it('waits for the consent reply, but not for any other reply', async () => {
    const calls: string[] = []
    const replies: Record<string, () => void> = {}
    const method = (name: string) => () => {
      calls.push(name)
      return new Promise<void>((resolve) => {
        replies[name] = resolve
      })
    }
    const client = createClient({
      track: method('track'),
      identify: method('identify'),
      alias: method('alias'),
      consent: method('consent')
    })

    client.consent({ functional: false, analytics: true, marketing: true, salesOfData: true })
    client.identify({ email: 'a@x.com' })
    client.alias('a@x.com')
    client.track('Purchase', {})

    await vi.waitFor(() => expect(calls).toEqual(['consent']))
    replies['consent']?.()
    await vi.waitFor(() => expect(calls).toEqual(['consent', 'identify', 'alias', 'track']))
  })
})
