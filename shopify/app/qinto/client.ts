import { QINTO_TIMEOUT_MS, qintoConfig } from './config'

export class QintoApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(path: string, status: number, code: string) {
    super(`Qinto ${path} -> ${status} ${code}`)
    this.name = 'QintoApiError'
    this.status = status
    this.code = code
  }
}

const qintoApi = async <T>(token: string, path: string, init?: { method: string; body?: unknown }): Promise<T> => {
  const response = await fetch(`${qintoConfig().apiOrigin}${path}`, {
    method: init?.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(QINTO_TIMEOUT_MS)
  }).catch(() => {
    throw new QintoApiError(path, 0, 'qinto_unavailable')
  })

  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    throw new QintoApiError(path, response.status, typeof body['error'] === 'string' ? body['error'] : 'unknown')
  }

  return body as T
}

type QintoTeam = { teamId: string; name: string | null }

export type QintoSite = {
  domainId: string
  name: string | null
  domain: string
  rootDomain: string
  status: 'pending' | 'active'
  developmentUrl: string | null
  deliveryMode: 'domain' | 'development_url'
}

type QintoMe = { user: { userId: string; email: string } | null }

type QintoDnsRecord = { type: string; name: string; value: string }

export type QintoSiteDns = { records: QintoDnsRecord[]; valid: boolean; required: boolean }

export type SiteOrigins = { originCheck: boolean; allowedOrigins: string[] }

export type SiteRef = { teamId: string; domainId: string }

const sitePath = (site: SiteRef): string => `/teams/${site.teamId}/domains/${site.domainId}`

export const getMe = (token: string): Promise<QintoMe> => qintoApi<QintoMe>(token, '/me')

export const listTeams = async (token: string): Promise<QintoTeam[]> => (await qintoApi<{ teams: QintoTeam[] }>(token, '/teams')).teams

export const listSites = async (token: string, teamId: string): Promise<QintoSite[]> =>
  (await qintoApi<{ sites: QintoSite[] }>(token, `/teams/${teamId}/domains`)).sites

export const getSite = async (token: string, site: SiteRef): Promise<QintoSite> =>
  (await qintoApi<{ site: QintoSite }>(token, sitePath(site))).site

export const createSite = async (token: string, teamId: string, rootDomain: string): Promise<QintoSite> => {
  const body = { rootDomain, mode: 'managed' }
  return (await qintoApi<{ site: QintoSite }>(token, `/teams/${teamId}/domains`, { method: 'POST', body })).site
}

export const getSiteDns = (token: string, site: SiteRef): Promise<QintoSiteDns> => qintoApi<QintoSiteDns>(token, `${sitePath(site)}/dns`)

/** `host` is what Qinto actually serves on, which differs from `site.domain` on a development URL. */
export const getSiteSnippet = (token: string, site: SiteRef): Promise<{ host: string; usingDevelopmentUrl: boolean }> =>
  qintoApi(token, `${sitePath(site)}/snippet`)

export const getSiteOrigins = (token: string, site: SiteRef): Promise<SiteOrigins> =>
  qintoApi<SiteOrigins>(token, `${sitePath(site)}/origins`)

export type SiteSettings = { tagGlobal: string | null; fallbackCookie: string | null; autoCapture: { pageLoad: boolean } }

export const getSiteSettings = async (token: string, site: SiteRef): Promise<SiteSettings> =>
  (await qintoApi<{ settings: SiteSettings }>(token, `${sitePath(site)}/settings`)).settings

export const updateSiteSettings = async (token: string, site: SiteRef, body: Partial<SiteSettings>): Promise<void> => {
  await qintoApi(token, `${sitePath(site)}/settings`, { method: 'PATCH', body })
}

type DeleteOutcome = { status: 'ok' } | { status: 'failed'; error: string }

/** Erases the whole person behind each value, on this site and every site sharing its visitor data. */
export const deleteVisitorData = async (token: string, site: SiteRef, values: string[], reference: string): Promise<DeleteOutcome[]> => {
  const body = { requests: values.map((value) => ({ value, reference })) }
  return (await qintoApi<{ results: DeleteOutcome[] }>(token, `${sitePath(site)}/visitor-data/delete`, { method: 'POST', body })).results
}

/** Replaces the whole list, so the caller merges into what it read. */
export const updateSiteOrigins = (token: string, site: SiteRef, allowedOrigins: string[]): Promise<SiteOrigins> =>
  qintoApi<SiteOrigins>(token, `${sitePath(site)}/origins`, { method: 'PATCH', body: { allowedOrigins } })
