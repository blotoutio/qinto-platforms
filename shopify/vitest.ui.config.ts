import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['test/ui/**/*.test.{ts,tsx}', 'test/config/**/*.test.ts'],
    restoreMocks: true
  }
})
