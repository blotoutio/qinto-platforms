import type { ConsentCategories } from './consent'
import type { Properties, Traits } from './mapping'
import type { Qinto } from './tag'

export type QintoClient = {
  track: (event: string, properties: Properties | Promise<Properties>) => void
  identify: (traits: Traits) => void
  alias: (id: string) => void
  consent: (categories: ConsentCategories) => void
}

// One chain: each call waits for the one before it, so consent lands first and customer details before their event.
export const createClient = (qinto: Qinto): QintoClient => {
  let chain: Promise<unknown> = Promise.resolve()
  const send = (method: keyof Qinto, args: unknown[] | Promise<unknown[]>): void => {
    chain = chain.then(async () => qinto[method](...(await args))).catch(() => undefined)
  }

  return {
    track: (event, properties) => {
      const args = Promise.resolve(properties).then((resolved) => [event, resolved])
      args.catch(() => undefined)
      send('track', args)
    },
    identify: (traits) => send('identify', [traits]),
    alias: (id) => send('alias', [id]),
    consent: (categories) => send('consent', [{ categories }])
  }
}
