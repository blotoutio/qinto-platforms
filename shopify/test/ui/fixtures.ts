import type { ReadyState } from '../../app/components/types'
import type { DashboardState, DestinationView, QintoAccount, SiteView } from '../../app/services/types'

type Step<S extends DashboardState['step']> = Extract<DashboardState, { step: S }>

const qinto: QintoAccount = { email: 'ops@acme.com', reconnect: false }

const site: SiteView = {
  teamId: 't1',
  domainId: 'd1',
  name: 'Acme',
  domain: 'acme.com',
  deployed: true,
  teamName: 'Acme Inc',
  settingsUrl: 'https://app.qinto.tech/team/t1/domain/d1/settings/general'
}

const dns = [{ type: 'CNAME', name: 'q', value: 'edge.qinto.tech', verified: false }]

const destination: DestinationView = {
  current: 'domain',
  domainHost: 'q.acme.com',
  devHost: 'acme-x7k2.qinto.dev',
  dnsVerified: true,
  dns
}

export const connect: Step<'connect'> = { step: 'connect', qinto: null }

export const reconnect: Step<'connect'> = { step: 'connect', qinto: { ...qinto, reconnect: true } }

export const choose: Step<'choose'> = {
  step: 'choose',
  qinto,
  choose: {
    teams: [
      { teamId: 't1', name: 'Acme Inc' },
      { teamId: 't2', name: 'Other team' }
    ],
    teamId: 't1',
    sites: [
      { teamId: 't1', domainId: 'd1', name: 'Acme', domain: 'acme.com', deployed: true },
      { teamId: 't1', domainId: 'd2', name: 'Shop', domain: 'shop.acme.com', deployed: false }
    ],
    suggestedDomain: 'acme.com'
  }
}

export const chooseNoTeams: Step<'choose'> = { ...choose, choose: { teams: [], teamId: null, sites: [], suggestedDomain: null } }

export const deploy: Step<'deploy'> = { step: 'deploy', qinto, site: { ...site, deployed: false }, dns }

export const ready: ReadyState = {
  step: 'ready',
  qinto,
  site,
  tracking: { pixelOn: true, pushedAt: new Date(Date.now() - 120_000).toISOString(), error: null },
  embed: { activateUrl: 'https://admin.shopify.com/store/acme/themes/current/editor?context=apps' },
  destination
}

export const dnsMissing: ReadyState = { ...ready, destination: { ...destination, dnsVerified: false } }

export const onDevUrl: ReadyState = { ...ready, destination: { ...destination, current: 'development_url', dnsVerified: false } }
