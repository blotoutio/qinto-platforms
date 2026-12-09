import { useState } from 'react'

import type { Destination, DestinationView } from '../services/dashboard.types'
import { isDestination } from '../services/dashboard.types'
import { DnsRecords } from './dns-records'
import { ErrorBanner } from './error-banner'
import { useIntent } from './use-intent'

type Props = { destination: DestinationView }

export function DestinationCard({ destination }: Props) {
  const [draft, setDraft] = useState<Destination>(destination.current)
  const { run, pending, error } = useIntent()
  const changed = draft !== destination.current
  const dnsMissing = destination.current === 'domain' && !destination.dnsVerified

  return (
    <s-section heading='Where events go'>
      <s-stack gap='base'>
        <ErrorBanner error={error} />
        <s-choice-list
          name='destination'
          label='Pick the address your storefront sends events to.'
          values={[draft]}
          onChange={(event) => {
            const value = event.currentTarget.values[0]
            if (isDestination(value)) {
              setDraft(value)
            }
          }}
        >
          <s-choice value='domain' disabled={!destination.domainHost}>
            Your domain (recommended)
            <s-text slot='details'>
              {destination.domainHost ?? 'Not set up'} · Visitors stay recognized across visits. Uses the DNS records you added.
            </s-text>
          </s-choice>
          <s-choice value='development_url' disabled={!destination.devHost}>
            Qinto test address
            <s-text slot='details'>{destination.devHost ?? 'Not available'} · Works without DNS. For testing only.</s-text>
          </s-choice>
        </s-choice-list>
        {draft === 'development_url' ? (
          <s-banner tone='warning'>Returning visitors will look new on this address. Use it for testing, then switch back.</s-banner>
        ) : null}
        {dnsMissing && !changed ? (
          <>
            <s-banner tone='warning' heading={`DNS records for ${destination.domainHost ?? 'your domain'} aren't in place yet`}>
              <s-paragraph>Nothing can arrive until you add them at your DNS provider.</s-paragraph>
            </s-banner>
            <DnsRecords records={destination.dns} />
          </>
        ) : null}
        {changed ? (
          <s-stack direction='inline' gap='base' justifyContent='end'>
            <s-button onClick={() => setDraft(destination.current)}>Cancel</s-button>
            <s-button variant='primary' loading={pending === 'destination'} onClick={() => run({ intent: 'destination', target: draft })}>
              Save
            </s-button>
          </s-stack>
        ) : null}
      </s-stack>
    </s-section>
  )
}
