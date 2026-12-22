import type { LoaderFunctionArgs } from 'react-router'

import { completeConnect } from '../services/qinto-connect.server'

const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const page = (message: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Blotout</title>
<style>body{font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:0 16px;color:#1c1917}</style>
</head><body><p>${escapeHtml(message)}</p></body></html>`

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { status, message } = await completeConnect(new URL(request.url))

  return new Response(page(message), {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
  })
}
