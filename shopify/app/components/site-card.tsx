import type { SiteView } from '../services/dashboard.types'
import { ErrorBanner } from './error-banner'
import { useIntent } from './use-intent'

type Props = { site: SiteView }

export function SiteCard({ site }: Props) {
  const { run, pending, error } = useIntent()

  return (
    <s-section heading='Qinto site'>
      <s-stack gap='base'>
        <ErrorBanner error={error} />
        <s-stack gap='small-500'>
          <s-text type='strong'>{site.domain ?? site.name}</s-text>
          <s-text color='subdued'>{site.teamName ? `${site.name} · ${site.teamName}` : site.name}</s-text>
        </s-stack>
        <s-stack direction='inline' gap='base'>
          <s-button loading={pending === 'changeSite'} onClick={() => run({ intent: 'changeSite' })}>
            Change site
          </s-button>
          <s-button variant='tertiary' icon='external' href={site.settingsUrl} target='_blank'>
            Site settings
          </s-button>
        </s-stack>
      </s-stack>
    </s-section>
  )
}
