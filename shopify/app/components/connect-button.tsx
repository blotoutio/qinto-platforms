import { useEffect, useRef, useState } from 'react'

import { ErrorBanner } from './error-banner'
import { useIntent } from './use-intent'

type Props = { label: string; variant?: 'primary' | 'secondary' }

export function ConnectButton({ label, variant = 'primary' }: Props) {
  const connect = useIntent()
  const check = useIntent()
  const popup = useRef<Window | null>(null)
  const [waiting, setWaiting] = useState(false)
  const authorizeUrl = connect.result?.ok ? connect.result.authorizeUrl : undefined

  useEffect(() => {
    setWaiting(authorizeUrl !== undefined)
    if (popup.current && connect.result) {
      if (authorizeUrl) {
        popup.current.location.href = authorizeUrl
      } else {
        popup.current.close()
      }
      popup.current = null
    }
  }, [connect.result, authorizeUrl])

  // The page data is fresh once a check succeeds, and this button may stay on screen with it.
  useEffect(() => {
    if (check.result?.ok) {
      setWaiting(false)
    }
  }, [check.result])

  const start = () => {
    // Opened inside the click so the browser allows it; the URL arrives from the server after.
    popup.current = window.open('', '_blank')
    connect.run({ intent: 'connect' })
  }

  return (
    <s-stack gap='base'>
      <ErrorBanner error={connect.error ?? check.error} />
      {waiting && authorizeUrl ? (
        <s-banner tone='info' heading='Waiting for Qinto…'>
          <s-paragraph>Approve the connection in the Qinto tab, then come back here.</s-paragraph>
          <s-button slot='secondary-actions' loading={check.pending === 'refresh'} onClick={() => check.run({ intent: 'refresh' })}>
            Check again
          </s-button>
          <s-button slot='secondary-actions' variant='tertiary' href={authorizeUrl} target='_blank'>
            Open Qinto again
          </s-button>
        </s-banner>
      ) : null}
      <s-stack direction='inline'>
        <s-button variant={variant} loading={connect.pending === 'connect'} onClick={start}>
          {label}
        </s-button>
      </s-stack>
    </s-stack>
  )
}
