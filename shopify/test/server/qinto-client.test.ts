import { afterEach, describe, expect, it } from 'vitest'

import {
  createSite,
  getMe,
  getSite,
  getSiteDns,
  getSiteOrigins,
  getSiteSnippet,
  listSites,
  listTeams,
  QintoApiError,
  updateSiteOrigins
} from '../../app/qinto/client'
import type { FetchStub } from './helpers'
import { json, qintoSite, SITE, stubFetch, TEAM } from './helpers'

const REF = { teamId: TEAM, domainId: SITE }
const SITE_PATH = `/teams/${TEAM}/domains/${SITE}`
let stub: FetchStub | undefined

afterEach(() => stub?.restore())

describe('qinto client', () => {
  it('sends the bearer token and reads each resource', async () => {
    stub = stubFetch({
      'GET /me': () => json({ user: { userId: 'u1', email: 'ops@acme.com' } }),
      'GET /teams': () => json({ teams: [{ teamId: TEAM, name: 'Acme' }] }),
      [`GET /teams/${TEAM}/domains`]: () => json({ sites: [qintoSite()] }),
      [`GET ${SITE_PATH}`]: () => json({ site: qintoSite() }),
      [`GET ${SITE_PATH}/dns`]: () => json({ records: [], valid: true, required: true }),
      [`GET ${SITE_PATH}/snippet`]: () => json({ host: 'q.acme.com', usingDevelopmentUrl: false }),
      [`GET ${SITE_PATH}/origins`]: () => json({ originCheck: true, allowedOrigins: [] })
    })

    expect((await getMe('qoa')).user?.email).toBe('ops@acme.com')
    expect(await listTeams('qoa')).toHaveLength(1)
    expect(await listSites('qoa', TEAM)).toHaveLength(1)
    expect((await getSite('qoa', REF)).domain).toBe('q.acme.com')
    expect((await getSiteDns('qoa', REF)).valid).toBe(true)
    expect((await getSiteSnippet('qoa', REF)).host).toBe('q.acme.com')
    expect((await getSiteOrigins('qoa', REF)).originCheck).toBe(true)
    expect(stub.calls.every((call) => call.auth === 'Bearer qoa')).toBe(true)
  })

  it('posts JSON bodies', async () => {
    stub = stubFetch({
      [`POST /teams/${TEAM}/domains`]: () => json({ site: qintoSite({ status: 'pending' }) }),
      [`PATCH ${SITE_PATH}/origins`]: () => json({ originCheck: true, allowedOrigins: ['https://a.com'] })
    })

    await createSite('qoa', TEAM, 'acme.com')
    await updateSiteOrigins('qoa', REF, ['https://a.com'])

    expect(JSON.parse(stub.calls[0]?.body ?? '')).toEqual({ rootDomain: 'acme.com', mode: 'managed' })
    expect(JSON.parse(stub.calls[1]?.body ?? '')).toEqual({ allowedOrigins: ['https://a.com'] })
  })

  it('throws Qinto’s error slug, or unknown without one', async () => {
    stub = stubFetch({
      'GET /me': () => json({ error: 'forbidden' }, 403),
      'GET /teams': () => new Response('oops', { status: 500 })
    })

    await expect(getMe('qoa')).rejects.toMatchObject({ status: 403, code: 'forbidden' })
    await expect(listTeams('qoa')).rejects.toThrow(QintoApiError)
    await expect(listTeams('qoa')).rejects.toMatchObject({ code: 'unknown' })
  })

  it('throws qinto_unavailable when Qinto cannot be reached', async () => {
    stub = stubFetch({})
    await expect(getMe('qoa')).rejects.toMatchObject({ status: 0, code: 'qinto_unavailable' })
  })

  it('throws qinto_unavailable when Qinto does not answer in time', async () => {
    const original = globalThis.fetch
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      throw new DOMException('timed out', 'TimeoutError')
    }) as typeof fetch

    await expect(getMe('qoa')).rejects.toMatchObject({ status: 0, code: 'qinto_unavailable' })
    globalThis.fetch = original
  })
})
