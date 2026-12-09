import type { CustomerPrivacyPayload } from '@shopify/web-pixels-extension'

type Privacy = CustomerPrivacyPayload['customerPrivacy']

export type ConsentCategories = {
  functional: boolean
  analytics: boolean
  marketing: boolean
  salesOfData: boolean
}

export const consentFrom = (privacy: Privacy): ConsentCategories => ({
  functional: privacy.preferencesProcessingAllowed,
  analytics: privacy.analyticsProcessingAllowed,
  marketing: privacy.marketingAllowed,
  salesOfData: privacy.saleOfDataAllowed
})
