import type { DnsRecord, SiteView } from '../services/dashboard.types'
import { DnsRecords } from './dns-records'
import { ErrorBanner } from './error-banner'
import { useIntent } from './use-intent'

type Props = { site: SiteView; dns: DnsRecord[] }

export function DeployScreen({ site, dns }: Props) {
  const { run, pending, error } = useIntent()

  return (
    <s-section heading='Deploy in Qinto'>
      <s-stack gap='base'>
        <ErrorBanner error={error} />
        {dns.length > 0 ? (
          <s-stack gap='base'>
            <s-paragraph>Add these records at your DNS provider. They can take a few minutes to show up.</s-paragraph>
            <DnsRecords records={dns} />
          </s-stack>
        ) : null}
        <s-paragraph>{site.domain ?? site.name} isn't deployed yet. Deploy it in Qinto, then come back. We'll pick it up.</s-paragraph>
        <s-stack direction='inline' gap='base'>
          <s-button variant='primary' href={site.settingsUrl} target='_blank'>
            Open Qinto
          </s-button>
          <s-button loading={pending === 'refresh'} onClick={() => run({ intent: 'refresh' })}>
            Check again
          </s-button>
          <s-button variant='tertiary' loading={pending === 'changeSite'} onClick={() => run({ intent: 'changeSite' })}>
            Choose another site
          </s-button>
        </s-stack>
      </s-stack>
    </s-section>
  )
}
