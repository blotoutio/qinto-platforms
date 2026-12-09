import { eq } from 'drizzle-orm'

import { db } from '../client'
import { onboarding, pixelState, qintoConnections, qintoOauthStates, sessionTable, siteSelections, stores } from '../schema'

export type SelectionRow = typeof siteSelections.$inferSelect
export type OnboardingRow = typeof onboarding.$inferSelect
type PixelStateRow = typeof pixelState.$inferSelect

export const touchStore = async (shop: string): Promise<void> => {
  await db.insert(stores).values({ shop }).onConflictDoNothing()
}

export const findSelection = async (shop: string): Promise<SelectionRow | undefined> => {
  const [row] = await db.select().from(siteSelections).where(eq(siteSelections.shop, shop)).limit(1)
  return row
}

type SelectionInput = Omit<SelectionRow, 'shop' | 'selectedAt'>

export const saveSelection = async (shop: string, input: SelectionInput): Promise<void> => {
  const row = { ...input, selectedAt: new Date() }
  await db
    .insert(siteSelections)
    .values({ shop, ...row })
    .onConflictDoUpdate({ target: siteSelections.shop, set: row })
}

export const updateDestination = async (
  shop: string,
  input: Pick<SelectionInput, 'deliveryHost' | 'usingDevelopmentUrl'>
): Promise<void> => {
  await db.update(siteSelections).set(input).where(eq(siteSelections.shop, shop))
}

export const clearSelection = async (shop: string): Promise<void> => {
  await db.delete(siteSelections).where(eq(siteSelections.shop, shop))
}

export const findOnboarding = async (shop: string): Promise<OnboardingRow | undefined> => {
  const [row] = await db.select().from(onboarding).where(eq(onboarding.shop, shop)).limit(1)
  return row
}

export const saveOnboarding = async (shop: string, input: { teamId: string; domainId: string | null }): Promise<void> => {
  await db
    .insert(onboarding)
    .values({ shop, ...input })
    .onConflictDoUpdate({ target: onboarding.shop, set: { ...input, updatedAt: new Date() } })
}

export const clearOnboarding = async (shop: string): Promise<void> => {
  await db.delete(onboarding).where(eq(onboarding.shop, shop))
}

export const findPixelState = async (shop: string): Promise<PixelStateRow | undefined> => {
  const [row] = await db.select().from(pixelState).where(eq(pixelState.shop, shop)).limit(1)
  return row
}

export const upsertPixelState = async (shop: string, patch: Partial<Omit<PixelStateRow, 'shop'>>): Promise<void> => {
  await db
    .insert(pixelState)
    .values({ shop, ...patch })
    .onConflictDoUpdate({ target: pixelState.shop, set: patch })
}

export const deleteShopData = async (shop: string): Promise<void> => {
  await db.batch([
    db.delete(sessionTable).where(eq(sessionTable.shop, shop)),
    db.delete(qintoConnections).where(eq(qintoConnections.shop, shop)),
    db.delete(qintoOauthStates).where(eq(qintoOauthStates.shop, shop)),
    db.delete(siteSelections).where(eq(siteSelections.shop, shop)),
    db.delete(onboarding).where(eq(onboarding.shop, shop)),
    db.delete(pixelState).where(eq(pixelState.shop, shop)),
    db.delete(stores).where(eq(stores.shop, shop))
  ])
}
