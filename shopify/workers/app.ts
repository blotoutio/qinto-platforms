import type { ServerBuild } from 'react-router'
import { createRequestHandler } from 'react-router'

import { keepGrantsAlive } from '../app/services/grant-keep-alive.server'

// The virtual module's `basename` is `string | undefined`, which `exactOptionalPropertyTypes` rejects.
const build = () => import('virtual:react-router/server-build') as Promise<unknown> as Promise<ServerBuild>
const requestHandler = createRequestHandler(build, import.meta.env.MODE)

export default {
  fetch: (request) => requestHandler(request),
  scheduled: (_controller, _env, ctx) => ctx.waitUntil(keepGrantsAlive())
} satisfies ExportedHandler<Env>
