import { useAppBridge } from '@shopify/app-bridge-react'
import { useEffect } from 'react'
import { useFetcher } from 'react-router'

import type { Intent, IntentResult } from '../services/dashboard.types'
import { toFormFields } from './intent'

export function useIntent() {
  const fetcher = useFetcher<IntentResult>()
  const shopify = useAppBridge()
  const result = fetcher.data

  useEffect(() => {
    if (result?.ok && result.message) {
      shopify.toast.show(result.message)
    }
  }, [result, shopify])

  return {
    run: (intent: Intent) => fetcher.submit(toFormFields(intent), { method: 'post' }),
    pending: fetcher.state === 'idle' ? null : fetcher.formData?.get('intent'),
    pendingForm: fetcher.formData,
    result,
    error: result?.ok === false ? result : null
  }
}
