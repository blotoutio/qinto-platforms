import { useState } from 'react'

import type { DashboardState } from '../services/dashboard.types'
import { ConnectButton } from './connect-button'
import { ErrorBanner } from './error-banner'
import { NewSiteForm } from './new-site-form'
import { SiteRow } from './site-row'
import { TeamPicker } from './team-picker'
import { useIntent } from './use-intent'

type Props = { choose: Extract<DashboardState, { step: 'choose' }>['choose'] }

export function ChooseScreen({ choose }: Props) {
  const [creating, setCreating] = useState(false)
  const select = useIntent()
  const selecting = select.pending === 'select' ? select.pendingForm?.get('domainId') : null
  const { teamId } = choose

  if (!teamId) {
    return (
      <s-section heading='Choose a site'>
        <s-stack gap='base'>
          <s-paragraph>You didn't approve this app for any Qinto team. Approve one, or create a team in Qinto first.</s-paragraph>
          <ConnectButton label='Choose teams in Qinto' />
        </s-stack>
      </s-section>
    )
  }

  return (
    <s-section heading='Choose a site'>
      <s-stack gap='base'>
        <s-paragraph>Pick the Qinto site this store sends events to.</s-paragraph>
        <TeamPicker teams={choose.teams} teamId={teamId} />
        <ErrorBanner error={select.error} />
        {choose.sites.length === 0 ? <s-paragraph color='subdued'>No sites in this team yet.</s-paragraph> : null}
        {choose.sites.map((site) => (
          <SiteRow
            key={site.domainId}
            site={site}
            busy={selecting === site.domainId}
            onSelect={() => select.run({ intent: 'select', teamId: site.teamId, domainId: site.domainId })}
          />
        ))}
        <s-divider />
        {creating ? (
          <NewSiteForm teamId={teamId} suggestedDomain={choose.suggestedDomain} onCancel={() => setCreating(false)} />
        ) : (
          <s-stack direction='inline'>
            <s-button icon='plus' onClick={() => setCreating(true)}>
              New site
            </s-button>
          </s-stack>
        )}
        <s-divider />
        <s-text color='subdued'>Not seeing a team? Only the teams you approved appear here.</s-text>
        <ConnectButton label='Change which teams' variant='secondary' />
      </s-stack>
    </s-section>
  )
}
