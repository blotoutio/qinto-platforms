import type { Qinto, QintoClient } from './types'

// Calls go out in call order. Only consent waits for its reply, so it lands before what it governs: q.js keeps send order on one socket.
export const createClient = (qinto: Qinto): QintoClient => {
  let chain: Promise<unknown> = Promise.resolve()
  const send = (method: keyof Qinto, args: unknown[] | Promise<unknown[]>): void => {
    chain = chain
      .then(async () => {
        const reply = qinto[method](...(await args)).catch(() => undefined)
        if (method === 'consent') {
          await reply
        }
      })
      .catch(() => undefined)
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
