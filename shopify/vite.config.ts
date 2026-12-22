import { cloudflare } from '@cloudflare/vite-plugin'
import { reactRouter } from '@react-router/dev/vite'
import { defineConfig } from 'vite'

// `shopify app dev` passes the tunnel origin as HOST; Vite reads HOST as its bind address.
if (process.env.HOST && !process.env.SHOPIFY_APP_URL) {
  process.env.SHOPIFY_APP_URL = process.env.HOST
}
delete process.env.HOST

const host = new URL(process.env.SHOPIFY_APP_URL || 'http://localhost').hostname
const local = host === 'localhost'

// The Worker never sees process.env, so the dev app's values from `shopify app dev` go in as vars.
// Serve only: on build they would be baked into build/server/wrangler.json.
const fromCli = (keys: string[]) => Object.fromEntries(keys.flatMap((key) => (process.env[key] ? [[key, process.env[key]]] : [])))

export default defineConfig(({ command }) => ({
  server: {
    allowedHosts: [host],
    port: Number(process.env.PORT || 3000),
    watch: { ignored: ['**/coverage/**'] },
    hmr: local
      ? { protocol: 'ws', host: 'localhost', port: 64999, clientPort: 64999 }
      : { protocol: 'wss', host, port: Number(process.env.FRONTEND_PORT) || 8002, clientPort: 443 }
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    cloudflare({
      viteEnvironment: { name: 'ssr' },
      ...(command === 'serve' && {
        config: {
          vars: {
            ...fromCli(['SHOPIFY_API_KEY', 'SHOPIFY_API_SECRET', 'SHOPIFY_APP_URL', 'SCOPES']),
            // Qinto registers only http://localhost/qinto/callback for dev, never a tunnel.
            ...(process.env.PORT && { QINTO_DEV_CALLBACK_ORIGIN: `http://localhost:${process.env.PORT}` })
          }
        }
      })
    }),
    reactRouter()
  ]
}))
