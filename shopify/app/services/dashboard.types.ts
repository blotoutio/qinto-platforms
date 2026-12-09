export type Destination = 'domain' | 'development_url'

export const isDestination = (value: unknown): value is Destination => value === 'domain' || value === 'development_url'

export type Team = { teamId: string; name: string }

export type Site = {
  teamId: string
  domainId: string
  name: string
  domain: string | null
  deployed: boolean
}

export type SiteView = Site & { teamName: string | null; settingsUrl: string }

export type DnsRecord = { type: string; name: string; value: string; verified: boolean }

export type QintoAccount = { email: string | null; reconnect: boolean }

export type Tracking = { pixelOn: boolean; pushedAt: string | null; error: string | null }

type Embed = { activateUrl: string }

export type DestinationView = {
  current: Destination
  domainHost: string | null
  devHost: string | null
  dnsVerified: boolean
  dns: DnsRecord[]
}

export type DashboardState =
  | { step: 'connect'; qinto: QintoAccount | null }
  | { step: 'choose'; qinto: QintoAccount; choose: { teams: Team[]; teamId: string | null; sites: Site[]; suggestedDomain: string | null } }
  | { step: 'deploy'; qinto: QintoAccount; site: SiteView; dns: DnsRecord[] }
  | { step: 'ready'; qinto: QintoAccount; site: SiteView; tracking: Tracking; embed: Embed; destination: DestinationView }
  | { step: 'unavailable' }

export type Intent =
  | { intent: 'connect' }
  | { intent: 'team'; teamId: string }
  | { intent: 'select'; teamId: string; domainId: string }
  | { intent: 'createSite'; teamId: string; rootDomain: string }
  | { intent: 'destination'; target: Destination }
  | { intent: 'tracking'; enabled: boolean }
  | { intent: 'changeSite' }
  | { intent: 'disconnect' }
  | { intent: 'refresh' }

// `authorizeUrl` must open in a new window: Qinto's consent screen refuses to render in the admin iframe.
export type IntentResult = { ok: true; authorizeUrl?: string; message?: string } | { ok: false; error: string; settingsUrl?: string }
