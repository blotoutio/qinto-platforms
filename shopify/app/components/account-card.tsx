import type { QintoAccount } from '../services/dashboard.types'
import { ErrorBanner } from './error-banner'
import { useIntent } from './use-intent'

type Props = { qinto: QintoAccount }

const MODAL_ID = 'disconnect-modal'

export function AccountCard({ qinto }: Props) {
  const { run, pending, error } = useIntent()

  return (
    <s-section heading='Qinto account'>
      <s-stack gap='base'>
        <ErrorBanner error={error} />
        <s-stack gap='small-500'>
          <s-text color='subdued'>Signed in</s-text>
          <s-text>{qinto.email ?? 'Connected'}</s-text>
        </s-stack>
        <s-stack gap='small-500'>
          <s-text color='subdued'>Access</s-text>
          <s-text>Read teams · manage this site</s-text>
        </s-stack>
        <s-stack direction='inline'>
          <s-button tone='critical' commandFor={MODAL_ID} command='--show' loading={pending === 'disconnect'}>
            Disconnect
          </s-button>
        </s-stack>
      </s-stack>
      <s-modal id={MODAL_ID} heading='Disconnect Qinto?'>
        <s-paragraph>Tracking stops and the pixel turns off. Your Qinto site and its data stay in Qinto.</s-paragraph>
        <s-button
          slot='primary-action'
          variant='primary'
          tone='critical'
          commandFor={MODAL_ID}
          command='--hide'
          onClick={() => run({ intent: 'disconnect' })}
        >
          Disconnect
        </s-button>
        <s-button slot='secondary-actions' commandFor={MODAL_ID} command='--hide'>
          Cancel
        </s-button>
      </s-modal>
    </s-section>
  )
}
