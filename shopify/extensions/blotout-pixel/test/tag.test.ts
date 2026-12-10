import { afterEach, describe, expect, it, vi } from 'vitest'

import { GLOBAL, loadTag } from '../src/tag'
import type { Qinto } from '../src/types'
import { fakeCookie, fakeWindow } from './fixtures'

type Holder = { _q: number; pageContext: () => unknown; then?: unknown }

const PAGE = { url: 'https://shop.com/products/shirt', referrer: 'https://google.com/' }
const SESSION = { id: 'ses_1', startedAt: 1700 }

const setup = (jar: Record<string, string> = {}, seen: Promise<void> = Promise.resolve()) => {
  const w = fakeWindow()
  const cookie = fakeCookie(jar)
  const qinto = loadTag({
    host: 'q.shop.com',
    rootDomain: 'shop.com',
    cookie,
    win: w.win,
    page: () => PAGE,
    clientId: () => 'client-1',
    clientSeen: seen
  })
  const holder = (w.win as unknown as Record<string, Holder>)[GLOBAL] as Holder

  return { ...w, cookie, qinto, holder }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => {
  vi.useRealTimers()
})

describe('loadTag', () => {
  it('binds window.qinto as a call queue whose calls settle when q.js answers', async () => {
    const { qinto, queue, holder } = setup()

    const call = qinto.track('PageView', {})
    expect(qinto.track).toBe((holder as unknown as Qinto).track)
    expect(queue().map(([name, args]) => [name, args])).toEqual([['track', ['PageView', {}]]])
    queue()[0]?.[2]('ok')
    await expect(call).resolves.toBe('ok')

    queue().splice(0)
    const failed = qinto.alias('a@x.com')
    queue()[0]?.[3](new Error('timeout'))
    await expect(failed).rejects.toThrow('timeout')
  })

  it('leaves then, ready, config and symbols alone so the holder is not mistaken for a promise', () => {
    const { holder } = setup()

    expect(holder.then).toBeUndefined()
    expect((holder as unknown as Record<string, unknown>)['ready']).toBeUndefined()
    expect((holder as unknown as Record<string, unknown>)['config']).toBeUndefined()
    expect((holder as unknown as Record<symbol, unknown>)[Symbol.iterator]).toBeUndefined()
    expect(holder._q).toBe(1)
  })

  it('loads q.js at once for a stored visitor and names the page and visit', async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] })
    const { scripts, holder } = setup({ q_user_id: 'anon_1', q_session: 'ses_0.900' }, new Promise(() => undefined))
    await flush()

    expect(scripts).toEqual([{ src: 'https://q.shop.com/q.js', async: true, dataset: { qintoGlobal: 'qinto' } }])
    expect(holder.pageContext()).toEqual({ ...PAGE, visitor: { id: 'anon_1', session: 'ses_0.900', fallbackId: 'client-1' } })

    vi.setSystemTime(1_000_000 + 31 * 60 * 1000)
    expect(holder.pageContext()).toEqual({ ...PAGE, visitor: { id: 'anon_1', session: undefined, fallbackId: 'client-1' } })
  })

  it('waits for Shopify client id before loading for a new visitor', async () => {
    let seen = (): void => undefined
    const { scripts, holder } = setup({}, new Promise((resolve) => (seen = resolve)))
    await flush()
    expect(scripts).toEqual([])
    expect(holder.pageContext()).toEqual({ ...PAGE, visitor: { id: undefined, session: undefined, fallbackId: 'client-1' } })

    seen()
    await flush()
    expect(scripts).toHaveLength(1)
  })

  it('still loads when the cookies cannot be read', async () => {
    const w = fakeWindow()
    const cookie = { get: vi.fn(() => Promise.reject(new Error('blocked'))), set: vi.fn() }
    loadTag({
      host: 'q.shop.com',
      rootDomain: 'shop.com',
      cookie,
      win: w.win,
      page: () => PAGE,
      clientId: () => undefined,
      clientSeen: Promise.resolve()
    })
    await flush()

    expect(w.scripts).toHaveLength(1)
  })

  it('stores a new visitor and visit on connect', async () => {
    const { connect, cookie, holder } = setup()
    await flush()
    connect({ anonId: 'anon_9', session: SESSION })
    await flush()

    expect(cookie.set.mock.calls).toEqual([
      ['q_user_id=anon_9; domain=shop.com; path=/; max-age=34560000; secure; samesite=strict'],
      ['q_session=ses_1.1700; domain=shop.com; path=/; max-age=1800; secure; samesite=strict']
    ])
    expect(holder.pageContext()).toMatchObject({ visitor: { id: 'anon_9', session: 'ses_1.1700' } })
  })

  it.each([
    [
      'the same stored visitor keeps only the visit',
      { q_user_id: 'anon_9' },
      { anonId: 'anon_9', session: SESSION },
      ['q_session=ses_1.1700']
    ],
    ['another stored visitor is never replaced', { q_user_id: 'anon_1' }, { anonId: 'anon_9', session: SESSION }, []],
    ['a connect without a visit stores the visitor only', {}, { anonId: 'anon_9' }, ['q_user_id=anon_9']]
  ])('on connect, %s', async (_name, jar, detail, written) => {
    const { connect, cookie } = setup(jar)
    await flush()
    connect(detail)
    await flush()

    expect(cookie.set.mock.calls.map(([value]) => value.split(';')[0])).toEqual(written)
  })

  it.each([[null], [{}], [{ anonId: 42 }], [{ anonId: 'anon_9; domain=evil.com' }]])('ignores a malformed connect: %j', async (detail) => {
    const { connect, cookie, holder } = setup()
    await flush()
    connect(detail)
    await flush()

    expect(cookie.set).not.toHaveBeenCalled()
    expect(holder.pageContext()).toMatchObject({ visitor: { id: undefined } })
  })

  it('drops a visit that would not be a safe cookie value', async () => {
    const { connect, cookie } = setup()
    await flush()
    connect({ anonId: 'anon_9', session: { id: 'ses;x', startedAt: 1 } })
    await flush()

    expect(cookie.set.mock.calls.map(([value]) => value.split(';')[0])).toEqual(['q_user_id=anon_9'])
  })

  it('keeps a visitor and visit from a connect that lands before the cookies are read', async () => {
    let read = (): void => undefined
    const w = fakeWindow()
    const cookie = {
      get: vi.fn((_name?: string) => new Promise<string>((resolve) => (read = () => resolve('anon_1')))),
      set: vi.fn(async (_value: string) => '')
    }
    loadTag({
      host: 'q.shop.com',
      rootDomain: 'shop.com',
      cookie,
      win: w.win,
      page: () => PAGE,
      clientId: () => undefined,
      clientSeen: Promise.resolve()
    })
    w.connect({ anonId: 'anon_9', session: SESSION })
    read()
    await flush()

    const holder = (w.win as unknown as Record<string, Holder>)[GLOBAL] as Holder
    expect(holder.pageContext()).toMatchObject({ visitor: { id: 'anon_9', session: 'ses_1.1700' } })
  })

  it('swallows a cookie write Shopify refuses', async () => {
    const { connect, cookie } = setup()
    cookie.set.mockRejectedValue(new Error('refused'))
    await flush()
    connect({ anonId: 'anon_9' })
    await flush()

    expect(cookie.set).toHaveBeenCalledOnce()
  })

  it('treats an unreadable cookie on connect as no stored visitor', async () => {
    const { connect, cookie } = setup()
    cookie.get.mockRejectedValue(new Error('blocked'))
    connect({ anonId: 'anon_9' })
    await flush()

    expect(cookie.set).toHaveBeenCalledOnce()
  })
})
