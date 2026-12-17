import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

const migrations = await readD1Migrations('./drizzle/migrations')

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          SHOPIFY_API_KEY: 'test-api-key',
          SHOPIFY_API_SECRET: 'test-api-secret',
          SHOPIFY_APP_URL: 'https://app.example.com',
          QINTO_API_ORIGIN: 'https://api.qinto.test',
          QINTO_AUTHORIZE_ORIGIN: 'https://portal.qinto.test',
          QINTO_CLIENT_ID: 'qc_test',
          QINTO_CLIENT_SECRET: 'qcs_test',
          // 32 bytes, base64: a test key, and the only place one is ever written down.
          TOKEN_KEK: 'dGVzdC1rZWstMzItYnl0ZXMtZXhhY3RseS0hIS0xMjM=',
          QINTO_DEV_CALLBACK_ORIGIN: '',
          TEST_MIGRATIONS: migrations
        }
      }
    })
  ],
  test: {
    include: ['test/server/**/*.test.ts'],
    setupFiles: ['./test/server/setup.ts'],
    coverage: {
      provider: 'istanbul',
      include: [
        'app/qinto/**',
        'app/shopify/**',
        'app/services/*.server.ts',
        'app/db/queries/**',
        'app/routes/qinto.*.tsx',
        'app/routes/webhooks.*.tsx'
      ],
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 }
    }
  }
})
