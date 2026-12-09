import type { QintoAccount } from '../services/dashboard.types'
import { ConnectButton } from './connect-button'

type Props = { qinto: QintoAccount | null }

export function ConnectScreen({ qinto }: Props) {
  return (
    <s-section>
      <s-stack gap='base'>
        {qinto?.reconnect ? (
          <s-banner tone='warning' heading='Your Qinto connection stopped working'>
            <s-paragraph>Nothing on your store has changed. Connect again with the same Qinto account to manage it.</s-paragraph>
          </s-banner>
        ) : null}
        <s-box inlineSize='48px' blockSize='48px'>
          <s-image src='/blotout-mark.svg' alt='' aspectRatio='1/1' />
        </s-box>
        <s-heading>Connect Blotout to Qinto</s-heading>
        <s-paragraph>
          Qinto measures your store from your own domain, so visitors stay recognized. Connect your Qinto account to choose the site this
          store sends events to.
        </s-paragraph>
        <ConnectButton label={qinto?.reconnect ? 'Reconnect Qinto' : 'Connect Qinto'} />
        <s-text color='subdued'>You'll approve on Qinto in a new tab, then come back here.</s-text>
      </s-stack>
    </s-section>
  )
}
