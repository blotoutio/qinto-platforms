import type { Site } from '../services/dashboard.types'

type Props = { site: Site; busy: boolean; onSelect: () => void }

export function SiteRow({ site, busy, onSelect }: Props) {
  return (
    <s-grid gridTemplateColumns='1fr auto' gap='base' alignItems='center'>
      <s-stack gap='small-500'>
        <s-text type='strong'>{site.domain ?? site.name}</s-text>
        {site.domain && site.name !== site.domain ? <s-text color='subdued'>{site.name}</s-text> : null}
      </s-stack>
      <s-stack direction='inline' gap='base' alignItems='center'>
        <s-badge tone={site.deployed ? 'success' : 'warning'}>{site.deployed ? 'Deployed' : 'Not deployed'}</s-badge>
        <s-button loading={busy} onClick={onSelect} accessibilityLabel={`Use ${site.domain ?? site.name}`}>
          Use this site
        </s-button>
      </s-stack>
    </s-grid>
  )
}
