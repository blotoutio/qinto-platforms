import { useState } from 'react'

import { ErrorBanner } from './error-banner'
import { useIntent } from './use-intent'

type Props = { teamId: string; suggestedDomain: string | null; onCancel: () => void }

export function NewSiteForm({ teamId, suggestedDomain, onCancel }: Props) {
  const [rootDomain, setRootDomain] = useState('')
  const { run, pending, error } = useIntent()

  return (
    <s-stack gap='base'>
      <ErrorBanner error={error} />
      <s-text-field
        label='Your store domain'
        details='Without https://, for example acme.com. Qinto picks the subdomain it sends events through.'
        placeholder='acme.com'
        value={rootDomain}
        onInput={(event) => setRootDomain(event.currentTarget.value)}
      />
      {suggestedDomain && rootDomain !== suggestedDomain ? (
        <s-stack direction='inline' gap='small' alignItems='center'>
          <s-text color='subdued'>From your Shopify store:</s-text>
          <s-button variant='tertiary' onClick={() => setRootDomain(suggestedDomain)}>
            {suggestedDomain}
          </s-button>
        </s-stack>
      ) : null}
      <s-stack direction='inline' gap='base'>
        <s-button
          variant='primary'
          loading={pending === 'createSite'}
          disabled={rootDomain === ''}
          onClick={() => run({ intent: 'createSite', teamId, rootDomain })}
        >
          Create site
        </s-button>
        <s-button onClick={onCancel}>Cancel</s-button>
      </s-stack>
    </s-stack>
  )
}
