import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (file: string): string => readFileSync(join(import.meta.dirname, '../..', file), 'utf8')

const tomlScopes = (file: string): string[] => [...read(file).matchAll(/^scopes = "([^"]*)"/gm)].map(([, scopes]) => scopes ?? '')
const wranglerScopes = (): string[] => [...read('wrangler.jsonc').matchAll(/"SCOPES": "([^"]*)"/g)].map(([, scopes]) => scopes ?? '')

describe('scopes', () => {
  it('are the same in both app configs and every Worker environment', () => {
    const all = [...tomlScopes('shopify.app.sandbox.toml'), ...tomlScopes('shopify.app.production.toml'), ...wranglerScopes()]

    expect(all).toHaveLength(5)
    expect(new Set(all).size).toBe(1)
  })
})
