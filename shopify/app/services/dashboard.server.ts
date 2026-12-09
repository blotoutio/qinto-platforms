import { env } from 'cloudflare:workers'

import { errorMessage } from '../components/messages'
import type { OnboardingRow, SelectionRow } from '../db/queries/shop'
import { findOnboarding, findPixelState, findSelection, saveOnboarding, touchStore } from '../db/queries/shop'
import type { QintoSite, QintoSiteDns, SiteRef } from '../qinto/client'
import { getSite, getSiteDns, listSites, listTeams, QintoApiError } from '../qinto/client'
import { isQintoId, siteSettingsUrl } from '../qinto/config'
import type { QintoConnection } from '../qinto/connection-store'
import {
  deleteConnection,
  findConnection,
  loadConnection,
  QintoGrantRevokedError,
  QintoNotConnectedError,
  revokeStoredGrant
} from '../qinto/connection-store'
import { QintoOauthError } from '../qinto/oauth'
import { SecretDecryptError, SecretKeyError } from '../qinto/secret'
import type { AdminClient } from '../shopify/admin'
import { suggestRootDomain } from '../shopify/shop'
import { embedActivateUrl } from '../shopify/theme-embed'
import type {
  DashboardState,
  Destination,
  DestinationView,
  DnsRecord,
  Intent,
  IntentResult,
  QintoAccount,
  Site,
  SiteView
} from './dashboard.types'
import { isDestination } from './dashboard.types'
import { startConnect } from './qinto-connect.server'
import type { SiteContext } from './site.server'
import { createNewSite, leaveSite, normalizeRootDomain, pushOrError, selectSite, switchDestination } from './site.server'
import { pushSettings, setTrackingEnabled } from './tracking.server'

type DashboardContext = { shop: string; admin: AdminClient }

const connectState = (qinto: QintoAccount | null): DashboardState => ({ step: 'connect', qinto })

/** Qinto answers 403/404 for a site this grant cannot see; any Qinto failure reads as "unknown", never as healthy. */
const orNull = <T>(promise: Promise<T>): Promise<T | null> =>
  promise.catch((error: unknown) => {
    if (error instanceof QintoApiError) {
      console.warn(error.message)
      return null
    }
    throw error
  })

type SiteSource = { domainId: string; name: string | null; host: string; domain: string | null; dev: string | null; deployed: boolean }

const fromQinto = (site: QintoSite): SiteSource => ({
  domainId: site.domainId,
  name: site.name,
  host: site.domain,
  domain: site.domain,
  dev: site.developmentUrl,
  deployed: site.status === 'active'
})

/** What select stored, for when Qinto cannot be read; a site is only ever selected once deployed. */
const fromSelection = (selection: SelectionRow): SiteSource => ({
  domainId: selection.domainId,
  name: selection.siteName,
  host: selection.deliveryHost,
  domain: selection.usingDevelopmentUrl ? null : selection.deliveryHost,
  dev: selection.usingDevelopmentUrl ? selection.deliveryHost : null,
  deployed: true
})

const toSite = (teamId: string, source: SiteSource): Site => ({
  teamId,
  domainId: source.domainId,
  name: source.name ?? source.host,
  domain: source.domain,
  deployed: source.deployed
})

const toSiteView = (teamId: string, source: SiteSource, teamName: string | null): SiteView => ({
  ...toSite(teamId, source),
  teamName,
  settingsUrl: siteSettingsUrl(teamId, source.domainId)
})

const isVerified = (dns: QintoSiteDns | null): boolean => dns !== null && (dns.valid || !dns.required)

const pendingRecords = (dns: QintoSiteDns | null): DnsRecord[] =>
  dns === null || isVerified(dns) ? [] : dns.records.map((record) => ({ ...record, verified: false }))

const toDestination = (current: Destination, source: SiteSource, dns: QintoSiteDns | null): DestinationView => ({
  current,
  domainHost: source.domain,
  devHost: source.dev,
  dnsVerified: isVerified(dns),
  dns: pendingRecords(dns)
})

type Connected = DashboardContext & { connection: QintoConnection; qinto: QintoAccount }

/** Only a hint for the new-site form, so a Shopify hiccup never blocks choosing a site. */
const suggestionFor = (ctx: Connected): Promise<string | null> =>
  suggestRootDomain(ctx.admin).catch((error: unknown) => {
    console.warn(`store domain unavailable for ${ctx.shop}: ${String(error)}`)
    return null
  })

const chooseState = async (ctx: Connected, requested: string | null): Promise<DashboardState> => {
  const token = ctx.connection.accessToken
  const teams = await listTeams(token)
  const teamViews = teams.map((team) => ({ teamId: team.teamId, name: team.name ?? team.teamId }))
  const teamId = teams.find((team) => team.teamId === requested)?.teamId ?? teams[0]?.teamId ?? null
  if (teamId === null) {
    return { step: 'choose', qinto: ctx.qinto, choose: { teams: teamViews, teamId, sites: [], suggestedDomain: null } }
  }

  const [sites, suggestedDomain] = await Promise.all([listSites(token, teamId), suggestionFor(ctx)])
  const siteViews = sites.map((site) => toSite(teamId, fromQinto(site)))
  return { step: 'choose', qinto: ctx.qinto, choose: { teams: teamViews, teamId, sites: siteViews, suggestedDomain } }
}

const teamNameOf = async (token: string, teamId: string): Promise<string | null> =>
  (await orNull(listTeams(token)))?.find((team) => team.teamId === teamId)?.name ?? null

const readyState = async (ctx: Connected, selection: SelectionRow): Promise<DashboardState> => {
  const token = ctx.connection.accessToken
  const [site, dns, pixel] = await Promise.all([
    orNull(getSite(token, selection)),
    orNull(getSiteDns(token, selection)),
    findPixelState(ctx.shop)
  ])
  const source = site === null ? fromSelection(selection) : fromQinto(site)

  return {
    step: 'ready',
    qinto: ctx.qinto,
    site: toSiteView(selection.teamId, source, selection.teamName),
    tracking: {
      pixelOn: pixel?.pushedEnabled === true,
      pushedAt: pixel?.pushedAt?.toISOString() ?? null,
      error: pixel?.lastPushError ? errorMessage(pixel.lastPushError) : null
    },
    embed: { activateUrl: embedActivateUrl(env.SHOPIFY_API_KEY) },
    destination: toDestination(selection.usingDevelopmentUrl ? 'development_url' : 'domain', source, dns)
  }
}

/** A site deployed in Qinto since it was chosen is picked up here, so "check again" needs no second click. */
const deployState = async (ctx: Connected, ref: SiteRef): Promise<DashboardState | null> => {
  const token = ctx.connection.accessToken
  const site = await orNull(getSite(token, ref))
  if (site === null) {
    await saveOnboarding(ctx.shop, { teamId: ref.teamId, domainId: null })
    return null
  }

  if (site.status === 'active') {
    const selected = await selectSite(ctx, ref)
    return selected.ok ? connectedState(ctx, null) : null
  }

  const [dns, teamName] = await Promise.all([orNull(getSiteDns(token, ref)), teamNameOf(token, ref.teamId)])
  return {
    step: 'deploy',
    qinto: ctx.qinto,
    site: toSiteView(ref.teamId, fromQinto(site), teamName),
    dns: pendingRecords(dns)
  }
}

const pendingRef = (row: OnboardingRow | undefined): SiteRef | null =>
  row?.teamId && row.domainId ? { teamId: row.teamId, domainId: row.domainId } : null

const connectedState = async (ctx: Connected, requestedTeam: string | null): Promise<DashboardState> => {
  const selection = await findSelection(ctx.shop)
  if (selection !== undefined) {
    return readyState(ctx, selection)
  }

  const onboardingRow = await findOnboarding(ctx.shop)
  const pending = pendingRef(onboardingRow)
  const deploy = pending === null ? null : await deployState(ctx, pending)
  if (deploy !== null) {
    return deploy
  }

  return chooseState(ctx, requestedTeam ?? onboardingRow?.teamId ?? null)
}

const isUnreadableGrant = (error: unknown, shop: string): boolean => {
  if (!(error instanceof SecretDecryptError || error instanceof SecretKeyError)) {
    return false
  }

  console.error(`qinto grant for ${shop} is unreadable: ${error.name}`)
  return true
}

export const getDashboard = async ({ shop, admin, url }: DashboardContext & { url: URL }): Promise<DashboardState> => {
  await touchStore(shop)
  const stored = await findConnection(shop)
  if (stored === undefined) {
    return connectState(null)
  }

  const reconnect = connectState({ email: stored.email, reconnect: true })
  if (stored.revoked) {
    return reconnect
  }

  try {
    const connection = await loadConnection(shop)
    const qinto = { email: stored.email, reconnect: false }
    return await connectedState({ shop, admin, connection, qinto }, url.searchParams.get('teamId'))
  } catch (error) {
    if (error instanceof QintoGrantRevokedError || isUnreadableGrant(error, shop)) {
      return reconnect
    }
    if (error instanceof QintoApiError || error instanceof QintoOauthError) {
      console.warn(`qinto unavailable: ${error.message}`)
      return { step: 'unavailable' }
    }
    throw error
  }
}

const withConnection = async (ctx: DashboardContext, run: (site: SiteContext) => Promise<IntentResult>): Promise<IntentResult> =>
  run({ ...ctx, connection: await loadConnection(ctx.shop) })

const refresh = async (ctx: DashboardContext): Promise<IntentResult> => {
  const selection = await findSelection(ctx.shop)
  if (selection !== undefined) {
    return pushOrError(await pushSettings(ctx.shop, ctx.admin, (await findPixelState(ctx.shop))?.trackingEnabled ?? true))
  }

  const pending = pendingRef(await findOnboarding(ctx.shop))
  return pending === null ? { ok: true } : withConnection(ctx, (site) => selectSite(site, pending))
}

const disconnect = async (ctx: DashboardContext): Promise<IntentResult> => {
  const stopped = await leaveSite(ctx.shop, ctx.admin)
  if (!stopped.pushed) {
    return pushOrError(stopped)
  }

  await revokeStoredGrant(ctx.shop)
  await deleteConnection(ctx.shop)
  return { ok: true }
}

const INVALID: IntentResult = { ok: false, error: 'invalid_request' }

const dispatch = async (ctx: DashboardContext, intent: Intent): Promise<IntentResult> => {
  switch (intent.intent) {
    case 'connect':
      return { ok: true, authorizeUrl: await startConnect(ctx.shop) }
    case 'team':
      if (!isQintoId(intent.teamId)) {
        return INVALID
      }
      await saveOnboarding(ctx.shop, { teamId: intent.teamId, domainId: null })
      return { ok: true }
    case 'select': {
      const ref = { teamId: intent.teamId, domainId: intent.domainId }
      return isQintoId(ref.teamId) && isQintoId(ref.domainId) ? withConnection(ctx, (site) => selectSite(site, ref)) : INVALID
    }
    case 'createSite': {
      const rootDomain = normalizeRootDomain(intent.rootDomain)
      if (!isQintoId(intent.teamId)) {
        return INVALID
      }
      return rootDomain === null
        ? { ok: false, error: 'invalid_domain' }
        : withConnection(ctx, (site) => createNewSite(site, intent.teamId, rootDomain))
    }
    case 'destination':
      return isDestination(intent.target) ? withConnection(ctx, (site) => switchDestination(site, intent.target)) : INVALID
    case 'tracking':
      return pushOrError(await setTrackingEnabled(ctx.shop, ctx.admin, intent.enabled))
    case 'changeSite':
      return pushOrError(await leaveSite(ctx.shop, ctx.admin))
    case 'disconnect':
      return disconnect(ctx)
    case 'refresh':
      return refresh(ctx)
  }
}

export const runIntent = async (ctx: DashboardContext, intent: Intent): Promise<IntentResult> => {
  try {
    return await dispatch(ctx, intent)
  } catch (error) {
    if (error instanceof QintoNotConnectedError) {
      return { ok: false, error: 'not_connected' }
    }
    if (error instanceof QintoGrantRevokedError || isUnreadableGrant(error, ctx.shop)) {
      return { ok: false, error: 'reconnect' }
    }
    if (error instanceof QintoApiError) {
      return { ok: false, error: error.code }
    }
    if (error instanceof QintoOauthError) {
      return { ok: false, error: 'qinto_unavailable' }
    }
    throw error
  }
}
