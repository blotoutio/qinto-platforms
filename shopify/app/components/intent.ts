import type { Intent } from '../services/dashboard.types'
import { isDestination } from '../services/dashboard.types'

type Field = (key: string) => string | null

const parsers: Record<Intent['intent'], (field: Field) => Intent | null> = {
  connect: () => ({ intent: 'connect' }),
  changeSite: () => ({ intent: 'changeSite' }),
  disconnect: () => ({ intent: 'disconnect' }),
  refresh: () => ({ intent: 'refresh' }),
  team: (field) => {
    const teamId = field('teamId')
    return teamId ? { intent: 'team', teamId } : null
  },
  select: (field) => {
    const teamId = field('teamId')
    const domainId = field('domainId')
    return teamId && domainId ? { intent: 'select', teamId, domainId } : null
  },
  createSite: (field) => {
    const teamId = field('teamId')
    const rootDomain = field('rootDomain')
    return teamId && rootDomain ? { intent: 'createSite', teamId, rootDomain } : null
  },
  destination: (field) => {
    const target = field('target')
    return isDestination(target) ? { intent: 'destination', target } : null
  },
  tracking: (field) => {
    const enabled = field('enabled')
    return enabled === 'true' || enabled === 'false' ? { intent: 'tracking', enabled: enabled === 'true' } : null
  }
}

const isIntentName = (value: string | null): value is Intent['intent'] => value !== null && Object.hasOwn(parsers, value)

export function parseIntent(form: FormData): Intent | null {
  const field: Field = (key) => {
    const value = form.get(key)
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
  }
  const name = field('intent')
  return isIntentName(name) ? parsers[name](field) : null
}

export const toFormFields = (intent: Intent): Record<string, string> =>
  Object.fromEntries(Object.entries(intent).map(([key, value]) => [key, String(value)]))
