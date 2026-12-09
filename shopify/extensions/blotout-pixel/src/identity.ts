import type { Traits } from './mapping'

export type Identify = (traits: Traits) => boolean

export const identitySender = (send: (traits: Traits) => void): Identify => {
  let sent: Traits = {}

  return (traits) => {
    const fresh = Object.keys(traits).filter((key) => sent[key] !== traits[key])
    if (fresh.length === 0) {
      return false
    }

    sent = { ...sent, ...traits }
    send(traits)

    return true
  }
}
