import type { DashboardState, Intent, Tracking } from '../services/dashboard.types'

export type ReadyState = Extract<DashboardState, { step: 'ready' }>

export type StepAction = { label: string } & ({ intent: Intent } | { href: string; target: '_top' | '_blank' })

type SetupItem = { title: string; details: string; done: boolean; action?: StepAction }

type NextStep = {
  heading: string
  body: string
  tone: 'success' | 'warning' | 'critical'
  action?: StepAction
}

const TURN_ON_PIXEL: StepAction = { label: 'Turn on', intent: { intent: 'tracking', enabled: true } }
const CHECK_AGAIN: StepAction = { label: 'Check again', intent: { intent: 'refresh' } }

const embedAction = (state: ReadyState, label: string): StepAction => ({ label, href: state.embed.activateUrl, target: '_top' })

const isTrackingLive = (tracking: Tracking): boolean => tracking.pixelOn && !tracking.error

export function setupItems(state: ReadyState, embedOn: boolean): SetupItem[] {
  const site = state.site.domain ?? state.site.name
  return [
    { title: 'Connected to Qinto', details: `Signed in as ${state.qinto.email ?? 'your Qinto account'}`, done: true },
    { title: 'Site chosen and deployed', details: state.site.deployed ? `${site} · deployed in Qinto` : site, done: state.site.deployed },
    {
      title: state.tracking.pixelOn ? 'Pixel on' : 'Pixel off',
      details: 'Sends page views, cart and checkout events',
      done: isTrackingLive(state.tracking),
      action: TURN_ON_PIXEL
    },
    {
      title: embedOn ? 'App embed on' : 'App embed off',
      details: 'Keeps visitors recognized longer and lets Qinto apps run on the page',
      done: embedOn,
      action: embedAction(state, 'Turn on')
    }
  ]
}

export function nextStep(state: ReadyState, embedOn: boolean): NextStep {
  const { tracking, destination } = state
  if (tracking.error) {
    return { heading: 'Tracking needs attention', body: tracking.error, tone: 'critical', action: CHECK_AGAIN }
  }
  if (!isTrackingLive(tracking)) {
    return {
      heading: 'Tracking is off',
      body: 'Turn it on to send your store events to Qinto.',
      tone: 'warning',
      action: { ...TURN_ON_PIXEL, label: 'Turn on tracking' }
    }
  }
  if (destination.current === 'domain' && !destination.dnsVerified) {
    return {
      heading: 'Add your DNS records',
      body: `Events can't reach ${destination.domainHost ?? 'your domain'} until its DNS records are in place. The records are below.`,
      tone: 'warning',
      action: CHECK_AGAIN
    }
  }
  if (!embedOn) {
    return {
      heading: 'Almost live',
      body: 'Tracking is on. Turn on the app embed so visitors stay recognized longer and Qinto apps can run on your pages.',
      tone: 'warning',
      action: embedAction(state, 'Turn on app embed')
    }
  }
  if (destination.current === 'development_url' && destination.domainHost) {
    return {
      heading: 'Live on the Qinto test address',
      body: 'Switch to your domain so returning visitors stay recognized.',
      tone: 'warning',
      action: { label: 'Use your domain', intent: { intent: 'destination', target: 'domain' } }
    }
  }
  return { heading: 'Live', body: 'Tracking is on.', tone: 'success' }
}
