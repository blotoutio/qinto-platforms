import type { DestinationView } from '../services/types'
import { DnsRecords } from './dns-records'
import { ErrorBanner } from './error-banner'
import { useIntent } from './use-intent'

type Props = { destination: DestinationView }

export function DestinationCard({ destination }: Props) {
  const { run, pending, error } = useIntent()
  const { domainHost, dnsVerified } = destination
  const onDomain = destination.current === 'domain'

  return (
    <s-section heading='Where events go'>
      <s-stack gap='base'>
        <ErrorBanner error={error} />
        {onDomain ? (
          <s-paragraph>{domainHost ?? 'Your domain'} · Your domain. Visitors stay recognized across visits.</s-paragraph>
        ) : (
          <s-paragraph>
            {destination.devHost ?? 'Qinto test address'} · Qinto test address. Works without DNS, for testing only.
          </s-paragraph>
        )}
        {onDomain && !dnsVerified ? (
          <s-banner tone='warning' heading={`DNS records for ${domainHost ?? 'your domain'} aren't in place yet`}>
            <s-paragraph>Nothing can arrive until you add them at your DNS provider.</s-paragraph>
          </s-banner>
        ) : null}
        {!onDomain && domainHost ? (
          <s-banner tone='warning'>
            Returning visitors look new on this address. Once Qinto has verified the DNS records for {domainHost}, switch to it. You can't
            switch back.
          </s-banner>
        ) : null}
        {dnsVerified ? null : <DnsRecords records={destination.dns} />}
        {!onDomain && domainHost ? (
          <s-stack direction='inline' justifyContent='end'>
            <s-button variant='primary' loading={pending === 'useDomain'} onClick={() => run({ intent: 'useDomain' })}>
              Use {domainHost}
            </s-button>
          </s-stack>
        ) : null}
      </s-stack>
    </s-section>
  )
}
