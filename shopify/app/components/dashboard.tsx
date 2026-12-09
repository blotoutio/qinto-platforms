import type { DashboardState } from '../services/dashboard.types'
import { ChooseScreen } from './choose-screen'
import { ConnectScreen } from './connect-screen'
import { DeployScreen } from './deploy-screen'
import { HelpCard } from './help-card'
import { ReadyAside, ReadyScreen } from './ready-screen'
import type { ReadyState } from './setup-steps'
import { UnavailableScreen } from './unavailable-screen'
import { useEmbedEnabled } from './use-embed-enabled'

type Props = { state: DashboardState }

function Screen({ state }: { state: Exclude<DashboardState, ReadyState> }) {
  switch (state.step) {
    case 'connect':
      return <ConnectScreen qinto={state.qinto} />
    case 'choose':
      return <ChooseScreen choose={state.choose} />
    case 'deploy':
      return <DeployScreen site={state.site} dns={state.dns} />
    case 'unavailable':
      return <UnavailableScreen />
  }
}

function Ready({ state }: { state: ReadyState }) {
  const embedOn = useEmbedEnabled() === true

  return (
    <s-page heading='Blotout' inlineSize='base'>
      <s-button slot='secondary-actions' href={state.site.settingsUrl} target='_blank'>
        Open in Qinto
      </s-button>
      <ReadyScreen state={state} embedOn={embedOn} />
      <s-box slot='aside'>
        <ReadyAside state={state} />
      </s-box>
    </s-page>
  )
}

export function Dashboard({ state }: Props) {
  if (state.step === 'ready') {
    return <Ready state={state} />
  }

  return (
    <s-page heading='Blotout' inlineSize='small'>
      <Screen state={state} />
      <HelpCard />
    </s-page>
  )
}
