import { isbot } from 'isbot'
import { renderToReadableStream } from 'react-dom/server'
import type { EntryContext } from 'react-router'
import { ServerRouter } from 'react-router'

import { addDocumentResponseHeaders } from './shopify.server'

export const streamTimeout = 5000

export default async function handleRequest(request: Request, status: number, headers: Headers, context: EntryContext) {
  addDocumentResponseHeaders(request, headers)
  let statusCode = status
  const body = await renderToReadableStream(<ServerRouter context={context} url={request.url} />, {
    signal: AbortSignal.timeout(streamTimeout + 1000),
    onError(error: unknown) {
      statusCode = 500
      console.error(error)
    }
  })
  if (isbot(request.headers.get('user-agent') ?? '')) {
    await body.allReady
  }
  headers.set('Content-Type', 'text/html')

  return new Response(body, { headers, status: statusCode })
}
