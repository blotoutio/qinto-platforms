import type { ConsentCategories, Privacy } from './types'

export const consentFrom = (privacy: Privacy): ConsentCategories => ({
  functional: privacy.preferencesProcessingAllowed,
  analytics: privacy.analyticsProcessingAllowed,
  marketing: privacy.marketingAllowed,
  salesOfData: privacy.saleOfDataAllowed
})
