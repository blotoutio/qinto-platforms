import type { Tracking } from '../services/dashboard.types'
import { ErrorBanner } from './error-banner'
import { timeAgo } from './time-ago'
import { useIntent } from './use-intent'

type Props = { tracking: Tracking }

export function TrackingCard({ tracking }: Props) {
  const { run, pending, error } = useIntent()

  return (
    <s-section heading='Tracking'>
      <s-stack gap='base'>
        <ErrorBanner error={error} />
        {tracking.error ? <s-banner tone='critical' heading={tracking.error} /> : null}
        <s-switch
          label='Send events to Qinto'
          details="Takes effect on each visitor's next page load."
          checked={tracking.pixelOn}
          disabled={pending === 'tracking'}
          onChange={(event) => run({ intent: 'tracking', enabled: event.currentTarget.checked })}
        />
        <s-text color='subdued'>Consent follows Shopify's cookie banner.</s-text>
        <s-text color='subdued'>
          {tracking.pushedAt ? `Last change reached Shopify ${timeAgo(tracking.pushedAt)}.` : "Settings haven't reached Shopify yet."}
        </s-text>
      </s-stack>
    </s-section>
  )
}
