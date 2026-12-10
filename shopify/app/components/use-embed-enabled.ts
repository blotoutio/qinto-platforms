import { useAppBridge } from '@shopify/app-bridge-react'
import { useEffect, useState } from 'react'

import { EMBED_HANDLE } from '../shopify/theme-embed'

export function useEmbedEnabled(): boolean | null {
  const shopify = useAppBridge()
  const [enabled, setEnabled] = useState<boolean | null>(null)

  useEffect(() => {
    let current = true
    shopify.app
      .extensions()
      .then((extensions) => {
        const embed = extensions
          .filter((extension) => extension.type === 'theme_app_extension')
          .flatMap((extension) => extension.activations)
          .find((activation) => 'handle' in activation && activation.handle === EMBED_HANDLE)
        if (current && embed && 'status' in embed) {
          setEnabled(embed.status === 'active')
        }
      })
      .catch((error: unknown) => console.warn('Could not read the app embed status', error))
    return () => {
      current = false
    }
  }, [shopify])

  return enabled
}
