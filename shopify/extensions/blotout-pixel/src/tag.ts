import type { ExtensionApi } from '@shopify/web-pixels-extension'

export type Page = { url: string; referrer?: string }

export const pageOf = ({ location, referrer }: { location: { href: string }; referrer: string }): Page => ({
  url: location.href,
  ...(referrer ? { referrer } : {})
})
export type Qinto = Record<'track' | 'identify' | 'alias' | 'consent', (...args: unknown[]) => Promise<unknown>>

type Call = [string, unknown[], (value: unknown) => void, (reason: unknown) => void]
type Holder = Record<string, unknown> & { q: Call[] }
type Connect = CustomEvent<{ anonId?: unknown; session?: { id?: unknown; startedAt?: unknown } } | null>

type TagOptions = {
  host: string
  rootDomain: string
  cookie: ExtensionApi['browser']['cookie']
  win: Window
  page: () => Page
  clientId: () => string | undefined
  clientSeen: Promise<void>
}

export const GLOBAL = 'qinto'
const UID_COOKIE = 'q_user_id'
const SESSION_COOKIE = 'q_session'
const UID_MAX_AGE = 400 * 24 * 60 * 60
const SESSION_MAX_AGE = 30 * 60
const COOKIE_VALUE = /^[\w.-]{1,200}$/

// Cookie values come from the event, so anything that could end the cookie string is dropped.
const readConnect = ({ detail }: Connect): { anonId: string; current: string | undefined } | undefined => {
  const { anonId, session } = detail ?? {}
  if (typeof anonId !== 'string' || !COOKIE_VALUE.test(anonId)) {
    return undefined
  }
  const joined = session ? `${String(session.id)}.${String(session.startedAt)}` : ''

  return { anonId, current: COOKIE_VALUE.test(joined) ? joined : undefined }
}

// Read by promise checks and by q.js itself, so they must never turn into queued calls.
const OWN_KEYS = new Set(['then', 'ready', 'config'])

export const loadTag = ({ host, rootDomain, cookie, win, page, clientId, clientSeen }: TagOptions): Qinto => {
  let visitorId: string | undefined
  let visit: string | undefined
  let visitExpiresAt = 0

  const keepVisit = (value: string): void => {
    visit = value
    visitExpiresAt = Date.now() + SESSION_MAX_AGE * 1000
  }

  const setCookie = (name: string, value: string, maxAge: number): void => {
    cookie.set(`${name}=${value}; domain=${rootDomain}; path=/; max-age=${maxAge}; secure; samesite=strict`).catch(() => undefined)
  }

  // The sandbox frame's own location is not the page, so the tag reads the page and visitor from here.
  const pageContext = () => {
    const session = visitorId && Date.now() < visitExpiresAt ? visit : undefined

    return { ...page(), visitor: { id: visitorId, session, fallbackId: clientId() } }
  }

  win.addEventListener('qinto:connect', async (event) => {
    const connected = readConnect(event as Connect)
    if (!connected) {
      return
    }
    const { anonId, current } = connected
    visitorId = anonId
    if (current) {
      keepVisit(current)
    }

    // A stored visitor is never replaced: Safari caps a script-written cookie at 7 days, and a theme tag's id wins a race.
    const stored = await cookie.get(UID_COOKIE).catch(() => undefined)
    if (!stored) {
      setCookie(UID_COOKIE, anonId, UID_MAX_AGE)
    }
    if (current && (!stored || stored === anonId)) {
      setCookie(SESSION_COOKIE, current, SESSION_MAX_AGE)
    }
  })

  const holder: Holder = { _q: 1, q: [], pageContext }
  const qinto = new Proxy(holder, {
    get: (target, name) => {
      if (typeof name !== 'string' || OWN_KEYS.has(name) || name in target) {
        return Reflect.get(target, name)
      }

      const call = (...args: unknown[]): Promise<unknown> => {
        const pending = new Promise((resolve, reject) => target.q.push([name, args, resolve, reject]))
        pending.catch(() => undefined)

        return pending
      }
      target[name] = call

      return call
    }
  }) as unknown as Qinto
  Object.defineProperty(win, GLOBAL, { value: qinto, writable: true, enumerable: true, configurable: true })

  const load = async (): Promise<void> => {
    const [uid, session] = await Promise.all([cookie.get(UID_COOKIE), cookie.get(SESSION_COOKIE)]).catch(() => [])
    visitorId ??= uid || undefined
    if (session && !visit) {
      keepVisit(session)
    }
    // Without a stored visitor, the first connect needs clientId to recover the visitor through its fallback id.
    if (!visitorId) {
      await clientSeen
    }

    const script = win.document.createElement('script')
    script.async = true
    script.src = `https://${host}/q.js`
    script.dataset['qintoGlobal'] = GLOBAL
    win.document.head.appendChild(script)
  }
  void load()

  return qinto
}
