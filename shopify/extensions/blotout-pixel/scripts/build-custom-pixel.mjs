// Usage: QINTO_HOST=q.shop.com QINTO_ROOT_DOMAIN=shop.com pnpm build:custom-pixel
import { join } from 'node:path'

import { build } from 'esbuild'

import { HOSTNAME } from '../src/hostname.ts'

const host = process.env.QINTO_HOST?.trim().toLowerCase() ?? ''
const rootDomain = process.env.QINTO_ROOT_DOMAIN?.trim().toLowerCase() ?? ''
if (!HOSTNAME.test(host) || !HOSTNAME.test(rootDomain)) {
  throw new Error('Set QINTO_HOST (the Qinto host) and QINTO_ROOT_DOMAIN (the store domain) to bare hostnames.')
}

const root = join(import.meta.dirname, '..')
await build({
  entryPoints: [join(root, 'src/custom-pixel.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  outfile: join(root, 'custom-pixel/custom-pixel.js'),
  define: { __HOST__: JSON.stringify(host), __ROOT_DOMAIN__: JSON.stringify(rootDomain) }
})
