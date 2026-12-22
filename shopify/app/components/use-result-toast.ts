import { useAppBridge } from '@shopify/app-bridge-react'
import { useEffect } from 'react'

import type { IntentResult } from '../services/types'

export function useResultToast(result: IntentResult | undefined) {
  const shopify = useAppBridge()

  useEffect(() => {
    if (result?.ok && result.message) {
      shopify.toast.show(result.message)
    }
  }, [result, shopify])
}
