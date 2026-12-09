import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, beforeEach, expect } from 'vitest'

let escaped: string[] = []

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
})

// Tests never reach the network: a fetch no stub answers fails the test that made it.
beforeEach(() => {
  escaped = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    escaped.push(input instanceof Request ? input.url : String(input))
    throw new Error('network is off in tests')
  }) as typeof fetch
})

afterEach(() => {
  expect(escaped, 'unstubbed fetch').toEqual([])
})
