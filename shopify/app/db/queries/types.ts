import type { onboarding, pixelState, siteSelections } from '../schema'

export type SelectionRow = typeof siteSelections.$inferSelect

export type OnboardingRow = typeof onboarding.$inferSelect

export type PixelStateRow = typeof pixelState.$inferSelect

export type SelectionInput = Omit<SelectionRow, 'shop' | 'selectedAt'>
