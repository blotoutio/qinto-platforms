import { useFetcher } from 'react-router'

import type { Intent, IntentResult } from '../services/types'
import { toFormFields } from './intent'
import { useResultToast } from './use-result-toast'

export function useIntent() {
  const fetcher = useFetcher<IntentResult>()
  const result = fetcher.data
  useResultToast(result)

  return {
    run: (intent: Intent) => fetcher.submit(toFormFields(intent), { method: 'post' }),
    pending: fetcher.state === 'idle' ? null : fetcher.formData?.get('intent'),
    pendingForm: fetcher.formData,
    result,
    error: result?.ok === false ? result : null
  }
}
