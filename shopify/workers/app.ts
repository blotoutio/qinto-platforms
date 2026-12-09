import type { ServerBuild } from 'react-router'
import { createRequestHandler } from 'react-router'

// The virtual module's `basename` is `string | undefined`, which `exactOptionalPropertyTypes` rejects.
const build = () => import('virtual:react-router/server-build') as Promise<unknown> as Promise<ServerBuild>
const requestHandler = createRequestHandler(build, import.meta.env.MODE)

export default {
  fetch: (request) => requestHandler(request)
} satisfies ExportedHandler<Env>
