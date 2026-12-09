import type { IntentResult } from '../services/dashboard.types'
import { errorMessage } from './messages'
import { SUPPORT_EMAIL } from './support'

type Props = { error: Extract<IntentResult, { ok: false }> | null }

export function ErrorBanner({ error }: Props) {
  if (!error) {
    return null
  }

  return (
    <s-banner tone='critical' heading={errorMessage(error.error)}>
      {error.settingsUrl ? (
        <s-button slot='secondary-actions' href={error.settingsUrl} target='_blank'>
          Deploy in Qinto
        </s-button>
      ) : (
        <s-paragraph>{`If it keeps happening, email ${SUPPORT_EMAIL}.`}</s-paragraph>
      )}
    </s-banner>
  )
}
