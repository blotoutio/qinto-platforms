import { AccountCard } from './account-card'
import { DestinationCard } from './destination-card'
import { HelpCard } from './help-card'
import { SetupChecklist } from './setup-checklist'
import type { ReadyState } from './setup-steps'
import { SiteCard } from './site-card'
import { StatusHero } from './status-hero'
import { TrackingCard } from './tracking-card'

type Props = { state: ReadyState }

export function ReadyScreen({ state, embedOn }: Props & { embedOn: boolean }) {
  return (
    <>
      <StatusHero state={state} embedOn={embedOn} />
      <SetupChecklist state={state} embedOn={embedOn} />
      <TrackingCard tracking={state.tracking} />
      <DestinationCard key={state.destination.current} destination={state.destination} />
    </>
  )
}

export function ReadyAside({ state }: Props) {
  return (
    <s-stack gap='base'>
      <SiteCard site={state.site} />
      <AccountCard qinto={state.qinto} />
      <HelpCard />
    </s-stack>
  )
}
