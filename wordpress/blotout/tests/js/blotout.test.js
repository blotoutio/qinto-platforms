import { describe, it, expect } from 'vitest'
import { load, flush, tracks, pageViews, qintoMock } from './harness.js'

const SYNC = 'https://store.test/wp-json/blotout/v1/sync'
const cfg = (extra = {}) => ({ sync: SYNC, woo: true, events: [], checkout: null, visitor: null, ...extra })
// A queued event as the server sends it, and a page event as PHP prints it.
const ev = (id, name, properties = {}) => ({ id, name, properties })
const pe = (name, properties = {}) => ({ name, properties })
const json = (s, k) => JSON.parse(s.getItem(k))

describe('boot guards', () => {
  it('does nothing without its data or window.qinto', async () => {
    const a = load({ noBlotout: true, cookie: '' })
    const b = load({ noQinto: true, cookie: '' })
    await flush()
    expect(a.fetchCalls).toEqual([])
    expect(b.fetchCalls).toEqual([])
  })

  it('waits for idle time and falls back to setTimeout', async () => {
    const t = load({ config: cfg({ events: [pe('ViewContent', { value: 1 })] }), noIdle: true })
    expect(tracks(t.calls)).toEqual([])
    await flush()
    expect(tracks(t.calls)).toEqual([['ViewContent', { value: 1 }]])
  })
})

describe('page events', () => {
  it('sends one PageView (q.js does not by default), then each page event', async () => {
    const t = load({ config: cfg({ events: [pe('ViewContent', { value: 2 }), pe('Search', { search: 'x' })] }), before: (w) => { w.document.title = 'Mug' } })
    await flush()
    expect(t.calls.filter((c) => c[0] === 'track').map((c) => c[1])).toEqual(['PageView', 'ViewContent', 'Search'])
    expect(pageViews(t.calls)).toEqual([{ path: '/', title: 'Mug' }])
  })

  it('never throws when qinto throws or rejects', async () => {
    const throwing = qintoMock({ track: () => { throw new Error('boom') }, identify: () => Promise.reject(new Error('no')) })
    const t = load({
      config: cfg({ events: [pe('ViewContent', {}), pe('Search', {})], visitor: { events: [], identify: { traits: { email: 'a@b.co' }, alias: ['a@b.co'] }, purchase: null } }),
      qinto: throwing,
    })
    await flush()
    expect(t.errors).toEqual([])
    expect(tracks(t.calls).length).toBe(2)
    expect(t.calls.filter((c) => c[0] === 'alias')).toEqual([])
  })

  it('survives malformed config and broken storage', async () => {
    const t = load({ config: cfg({ events: 'nope', visitor: { events: [null, 5, ev('x1', 'AddToCart')] } }), session: { blotout_seen: '{bad' } })
    await flush()
    expect(t.errors).toEqual([])
    expect(tracks(t.calls)).toEqual([['AddToCart', {}]])
  })
})

describe('private payload', () => {
  it('sends private events, identify and Purchase at script run, page events in idle', () => {
    const t = load({ config: cfg({ events: [pe('ViewContent', {})], visitor: { events: [ev('p', 'AddToCart')], identify: { traits: { email: 'a@b.co' } }, purchase: { orderId: '1', properties: { orderId: '1' } } } }) })
    expect(tracks(t.calls)).toEqual([['AddToCart', {}], ['Purchase', { orderId: '1' }]])
    expect(t.calls.filter((c) => c[0] === 'identify').length).toBe(1)
  })

  it.each(['throws', 'is missing'])('dedupes in memory when storage %s', async (mode) => {
    const before = (w) => ['sessionStorage', 'localStorage'].forEach((k) => Object.defineProperty(w, k, mode === 'throws' ? { get: () => { throw new Error('denied') } } : { value: undefined }))
    const p = { orderId: '7', properties: {} }
    const t = load({ before, wpData: true, config: cfg({ visitor: { events: [ev('m1', 'AddToCart')], purchase: p } }) })
    t.data.stores['wc/store/cart'] = { getCartData: () => ({ extensions: { blotout: { events: [ev('m1', 'AddToCart')] } } }) }
    await flush()
    t.data.fire()
    await flush()
    expect(tracks(t.calls)).toEqual([['AddToCart', {}], ['Purchase', {}]])
    expect(t.errors).toEqual([])
  })

  it('dedupes queued events by id and keeps the last 50', async () => {
    const seen = Array.from({ length: 50 }, (_, i) => `s${i}`)
    const t = load({
      config: cfg({ visitor: { events: [ev('s3', 'AddToCart'), ev('n1', 'AddToCart', { value: 1 }), ev('n1', 'AddToCart')] } }),
      session: { blotout_seen: JSON.stringify(seen) },
    })
    await flush()
    expect(tracks(t.calls)).toEqual([['AddToCart', { value: 1 }]])
    const after = json(t.session(), 'blotout_seen')
    expect(after.length).toBe(50)
    expect(after.at(-1)).toBe('n1')
    expect(after).not.toContain('s0')
  })

  it('sends Purchase once per order id, remembering the last 20', async () => {
    const orders = Array.from({ length: 20 }, (_, i) => `o${i}`)
    const p = { orderId: '99', properties: { orderId: '99', value: 10 } }
    const t = load({ config: cfg({ visitor: { purchase: p } }), local: { blotout_orders: JSON.stringify(orders) } })
    await flush()
    expect(tracks(t.calls)).toEqual([['Purchase', { orderId: '99', value: 10 }]])
    const after = json(t.local(), 'blotout_orders')
    expect(after.length).toBe(20)
    expect(after.at(-1)).toBe('99')

    const again = load({ config: cfg({ visitor: { purchase: p } }), local: { blotout_orders: JSON.stringify(after) } })
    await flush()
    expect(tracks(again.calls)).toEqual([])
  })

  it('identifies, then aliases in order only after identify resolves', async () => {
    const order = []
    let release
    const q = qintoMock({
      identify: () => new Promise((r) => { release = r }),
      alias: (id) => { order.push(id); return id === 'a@b.co' ? Promise.reject(new Error('x')) : Promise.resolve() },
    })
    const t = load({ config: cfg({ visitor: { identify: { traits: { email: ' a@b.co ', phone: '', city: null, first_name: 'Ann' }, alias: ['a@b.co', 'wp:7'] } } }), qinto: q })
    await flush()
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'a@b.co', first_name: 'Ann' }]])
    expect(order).toEqual([])
    release()
    await flush()
    expect(order).toEqual(['a@b.co', 'wp:7'])
  })

  it('skips identify without email or phone, and when the same traits were sent this session', async () => {
    const none = load({ config: cfg({ visitor: { identify: { traits: { first_name: 'A', email: 'not-an-email' }, alias: [] } } }) })
    await flush()
    expect(none.calls.filter((c) => c[0] === 'identify')).toEqual([])

    const first = load({ config: cfg({ visitor: { identify: { traits: { phone: '021 555 0199' }, alias: [] } } }) })
    await flush()
    const stored = first.session().getItem('blotout_id')
    expect(stored).toBeTruthy()
    const second = load({ config: cfg({ visitor: { identify: { traits: { phone: '021 555 0199' }, alias: [] } } }), session: { blotout_id: stored } })
    await flush()
    expect(second.calls.filter((c) => c[0] === 'identify')).toEqual([])
  })

  it('drops a phone under 7 digits, a half-typed number many visitors share', async () => {
    const t = load({ config: cfg({ visitor: { identify: { traits: { email: 'a@x.io', phone: '+1 415' }, alias: [] } } }) })
    await flush()
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'a@x.io' }]])
  })
})

describe('/sync trigger', () => {
  const run = async (cookie, session) => {
    const t = load({ cookie, session })
    await flush()
    return t
  }

  it('syncs when truid is missing, POSTing same-origin JSON', async () => {
    const t = await run('', {})
    expect(t.fetchCalls).toEqual([[SYNC, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' }]])
  })

  it('syncs for a missing truid once per session, so blocked cookies cannot loop', async () => {
    const first = await run('', {})
    expect(first.fetchCalls.length).toBe(1)
    expect(first.session().getItem('blotout_t')).toBe('1')
    expect((await run('', { blotout_t: '1', blotout_h: '""' })).fetchCalls.length).toBe(0)
    expect((await run('woocommerce_cart_hash=h2', { blotout_t: '1', blotout_h: '"h1"' })).fetchCalls.length).toBe(1)
  })

  it('on the first page with truid only stores the hash', async () => {
    const t = await run('truid=x; woocommerce_cart_hash=h1', {})
    expect(t.fetchCalls).toEqual([])
    expect(json(t.session(), 'blotout_h')).toBe('h1')
  })

  it('syncs when the cart hash changed, and not when it is the same', async () => {
    expect((await run('truid=x; woocommerce_cart_hash=h2', { blotout_h: '"h1"' })).fetchCalls.length).toBe(1)
    expect((await run('truid=x; woocommerce_cart_hash=h1', { blotout_h: '"h1"' })).fetchCalls.length).toBe(0)
    expect((await run('truid=x', { blotout_h: '"h1"' })).fetchCalls.length).toBe(1)
    expect((await run('truid=x', { blotout_h: '""' })).fetchCalls.length).toBe(0)
  })

  it('does not sync when inline events were delivered with the new hash', async () => {
    const t = load({ cookie: 'truid=x; woocommerce_cart_hash=h2', session: { blotout_h: '"h1"' }, config: cfg({ visitor: { events: [ev('a', 'AddToCart')] } }) })
    await flush()
    expect(t.fetchCalls).toEqual([])
    expect(json(t.session(), 'blotout_h')).toBe('h2')
  })

  it('handles the /sync response events and identify', async () => {
    const t = load({ cookie: '', syncResponse: { events: [ev('z', 'RemoveFromCart', { value: 3 })], identify: { traits: { email: 'x@y.io' }, alias: ['x@y.io'] } } })
    await flush()
    expect(tracks(t.calls)).toEqual([['RemoveFromCart', { value: 3 }]])
    expect(t.calls.filter((c) => c[0] !== 'track')).toEqual([['identify', { email: 'x@y.io' }], ['alias', 'x@y.io']])
  })

  it('swallows fetch failures and bad responses', async () => {
    const a = load({ cookie: '', fetchImpl: () => Promise.reject(new Error('net')) })
    const b = load({ cookie: '', fetchImpl: () => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }) })
    const c = load({ cookie: '', fetchImpl: () => { throw new Error('sync') } })
    await flush()
    expect([a, b, c].flatMap((t) => t.errors)).toEqual([])
  })
})

const WC = { url: '/?wc-ajax=add_to_cart' }

describe('Woo AJAX fragments', () => {
  const frag = (id) => ({ responseJSON: { fragments: { blotout: JSON.stringify({ events: [ev(id, 'AddToCart')] }) } } })

  it('delivers synchronously, before any navigation', async () => {
    const t = load({ jquery: true })
    t.$.trigger('ajaxComplete', null, frag('s1'), { url: 'https://store.test/shop/?wc-ajax=add_to_cart&x=1' })
    expect(tracks(t.calls)).toEqual([['AddToCart', {}]])
  })

  it.each([
    ['cross-origin', 'https://evil.test/?wc-ajax=add_to_cart'],
    ['not wc-ajax', '/wp-admin/admin-ajax.php?action=x'],
    ['wc-ajax only in the path', '/wc-ajax=x/'],
  ])('ignores a %s reply carrying fragments.blotout', async (_, url) => {
    const t = load({ jquery: true })
    t.$.trigger('ajaxComplete', null, frag('x1'), { url })
    t.$.trigger('ajaxComplete', null, frag('x2'), {})
    await flush()
    expect(tracks(t.calls)).toEqual([])
    expect(t.errors).toEqual([])
  })

  it('reads fragments.blotout from responseJSON or responseText', async () => {
    const t = load({ jquery: true })
    await flush()
    const frag = { events: [ev('f1', 'AddToCart', { value: 5 })], identify: null }
    t.$.trigger('ajaxComplete', null, { responseJSON: { fragments: { blotout: JSON.stringify(frag) } } }, WC)
    t.$.trigger('ajaxComplete', null, { responseText: JSON.stringify({ fragments: { blotout: JSON.stringify({ events: [ev('f2', 'RemoveFromCart')] }) } }) }, WC)
    t.$.trigger('ajaxComplete', null, { responseJSON: { fragments: { blotout: JSON.stringify(frag) } } }, WC)
    t.$.trigger('ajaxComplete', null, { responseText: '<html>' }, WC)
    t.$.trigger('ajaxComplete', null, { responseJSON: { fragments: { blotout: '{bad' } } }, WC)
    t.$.trigger('ajaxComplete', null, undefined, undefined)
    await flush()
    expect(tracks(t.calls)).toEqual([['AddToCart', { value: 5 }], ['RemoveFromCart', {}]])
    expect(t.errors).toEqual([])
  })

  it('stores the current cart hash after a fragment delivery', async () => {
    const t = load({ jquery: true, cookie: 'truid=x; woocommerce_cart_hash=h1', session: { blotout_h: '"h1"' } })
    await flush()
    t.d.cookie = 'woocommerce_cart_hash=h9'
    t.$.trigger('ajaxComplete', null, { responseJSON: { fragments: { blotout: JSON.stringify({ events: [] }) } } }, WC)
    await flush()
    expect(json(t.session(), 'blotout_h')).toBe('h9')
  })

  it('calls /sync after updated_cart_totals', async () => {
    const t = load({ jquery: true, cookie: 'truid=x', session: { blotout_h: '""' } })
    await flush()
    expect(t.fetchCalls.length).toBe(0)
    t.$.trigger('updated_cart_totals')
    await flush()
    expect(t.fetchCalls.length).toBe(1)
  })
})

describe('cart changed outside our channels', () => {
  const base = { jquery: true, cookie: 'truid=x; woocommerce_cart_hash=h1', session: { blotout_h: '"h1"' } }

  it.each(['wc-blocks_added_to_cart', 'wc-blocks_removed_from_cart'])('syncs after %s on body when the hash moved', async (name) => {
    const t = load({ ...base, syncResponse: { events: [ev('p1', 'AddToCart', { value: 4 })] } })
    await flush()
    t.d.body.dispatchEvent(new t.w.Event(name, { bubbles: true }))
    await flush(350)
    expect(t.fetchCalls.length).toBe(0)
    t.d.cookie = 'woocommerce_cart_hash=h2'
    t.d.body.dispatchEvent(new t.w.Event(name, { bubbles: true }))
    t.d.body.dispatchEvent(new t.w.Event(name, { bubbles: true }))
    await flush(350)
    expect(t.fetchCalls.length).toBe(1)
    expect(tracks(t.calls)).toEqual([['AddToCart', { value: 4 }]])
  })

  it('jQuery added_to_cart syncs only when fragments did not deliver', async () => {
    const t = load(base)
    await flush()
    t.d.cookie = 'woocommerce_cart_hash=h2'
    t.$.trigger('ajaxComplete', null, { responseJSON: { fragments: { blotout: JSON.stringify({ events: [ev('f1', 'AddToCart')] }) } } }, WC)
    t.$.trigger('added_to_cart')
    await flush(350)
    expect(t.fetchCalls.length).toBe(0)
    t.d.cookie = 'woocommerce_cart_hash=h3'
    t.$.trigger('removed_from_cart')
    await flush(350)
    expect(t.fetchCalls.length).toBe(1)
  })

  it('sends an event delivered by both Store API and /sync once', async () => {
    const t = load({ ...base, wpData: true, syncResponse: { events: [ev('d1', 'AddToCart')] } })
    t.data.stores['wc/store/cart'] = { getCartData: () => ({ extensions: { blotout: { events: [ev('d1', 'AddToCart')] } } }) }
    await flush()
    t.data.fire()
    t.d.cookie = 'woocommerce_cart_hash=h2'
    t.d.body.dispatchEvent(new t.w.Event('wc-blocks_added_to_cart'))
    await flush(350)
    expect(t.fetchCalls.length).toBe(1)
    expect(tracks(t.calls)).toEqual([['AddToCart', {}]])
  })
})

describe('Store API (wp.data)', () => {
  it('sends extensions.blotout events once each', async () => {
    const t = load({ wpData: true })
    let cart = { extensions: {} }
    t.data.stores['wc/store/cart'] = { getCartData: () => cart }
    await flush()
    cart = { extensions: { blotout: { events: [ev('b1', 'AddToCart', { value: 1 })] } } }
    t.data.fire()
    t.data.fire()
    cart = { extensions: { blotout: { events: [ev('b1', 'AddToCart'), ev('b2', 'RemoveFromCart')] } } }
    t.data.fire()
    await flush()
    expect(tracks(t.calls)).toEqual([['AddToCart', { value: 1 }], ['RemoveFromCart', {}]])
  })

  it('drains the server queue once per new extension with events, so another tab cannot resend them', async () => {
    const t = load({ wpData: true })
    let cart = { extensions: { blotout: { events: [] } } }
    t.data.stores['wc/store/cart'] = { getCartData: () => cart }
    await flush()
    t.data.fire()
    await flush()
    expect(t.fetchCalls.length).toBe(0)
    cart = { extensions: { blotout: { events: [ev('b1', 'AddToCart')] } } }
    t.d.cookie = 'woocommerce_cart_hash=h2'
    t.data.fire()
    t.data.fire()
    // The block button's own wc-blocks_added_to_cart joins the same debounced /sync.
    t.d.body.dispatchEvent(new t.w.Event('wc-blocks_added_to_cart'))
    await flush(350)
    expect(t.fetchCalls.length).toBe(1)
    expect(tracks(t.calls)).toEqual([['AddToCart', {}]])
  })

  it('drains the queue the block cart showed even when the cart hash did not move', async () => {
    const t = load({ wpData: true, cookie: 'truid=x; woocommerce_cart_hash=h1', session: { blotout_h: '"h1"' } })
    t.data.stores['wc/store/cart'] = { getCartData: () => ({ extensions: { blotout: { events: [ev('r1', 'RemoveFromCart')] } } }) }
    await flush()
    t.data.fire()
    await flush(350)
    expect(tracks(t.calls)).toEqual([['RemoveFromCart', {}]])
    expect(t.fetchCalls.length).toBe(1)
  })

  it('starts watching a block cart whose wp.data loads only after a click (older mini-cart)', async () => {
    const t = load({})
    await flush()
    const data = { stores: {}, subs: [], select: (n) => data.stores[n], subscribe: (fn) => data.subs.push(fn) }
    data.stores['wc/store/cart'] = { getCartData: () => ({ extensions: { blotout: { events: [ev('m1', 'RemoveFromCart', { value: 1 })] } } }) }
    t.w.wp = { data }
    t.d.body.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true }))
    await flush()
    data.subs.forEach((fn) => fn())
    await flush()
    expect(data.subs.length).toBe(1)
    expect(tracks(t.calls)).toEqual([['RemoveFromCart', { value: 1 }]])
  })

  it('syncs after an Interactivity API cart change even when the cart hash did not move (newer mini-cart)', async () => {
    const t = load({ cookie: 'truid=x; woocommerce_cart_hash=h1', session: { blotout_h: '"h1"' }, syncResponse: { events: [ev('i1', 'RemoveFromCart')] } })
    await flush()
    const fire = (type) => t.w.dispatchEvent(new t.w.CustomEvent('wc-blocks_store_sync_required', { detail: { type } }))
    fire('from_@wordpress/data')
    await flush(350)
    expect(t.fetchCalls.length).toBe(0)
    fire('from_iAPI')
    t.d.body.dispatchEvent(new t.w.Event('wc-blocks_added_to_cart', { bubbles: true }))
    await flush(350)
    expect(t.fetchCalls.length).toBe(1)
    expect(tracks(t.calls)).toEqual([['RemoveFromCart', {}]])
  })

  it('ignores a missing cart store', async () => {
    const t = load({ wpData: true })
    await flush()
    t.data.fire()
    t.data.stores['wc/store/cart'] = { getCartData: () => { throw new Error('x') } }
    t.data.fire()
    await flush()
    expect(t.errors).toEqual([])
  })
})

const CHECKOUT = { currency: 'EUR', value: 12.5, contents: [{ id: '1' }] }
const CLASSIC = `
<form class="checkout woocommerce-checkout">
  <input id="billing_email" value=""><input id="billing_phone" value="">
  <input id="billing_first_name" value="Ann"><input id="billing_last_name" value="">
  <input id="billing_city" value=""><input id="shipping_city" value="Paris">
  <select id="billing_country"><option value="FR" selected>FR</option></select>
  <input id="billing_state" value=""><input id="billing_postcode" value="75001">
  <input type="radio" name="shipping_method[0]" value="flat_rate:1" checked>
  <input type="radio" name="shipping_method[0]" value="free_shipping:2">
  <input type="radio" name="payment_method" value="cod">
  <input type="radio" name="payment_method" value="bacs">
  <input id="other" name="password" value="secret">
</form>`
const change = (t, el) => el.dispatchEvent(new t.w.Event('change', { bubbles: true }))

describe('classic checkout', () => {
  it('sends AddShippingInfo / AddPaymentInfo once per changed value, not for the defaults on load', async () => {
    const t = load({ config: cfg({ checkout: CHECKOUT }), html: CLASSIC, jquery: true })
    await flush()
    t.$.trigger('updated_checkout')
    t.$.trigger('updated_checkout')
    const [, free] = t.d.querySelectorAll('[name^="shipping_method"]')
    const [cod, bacs] = t.d.querySelectorAll('[name="payment_method"]')
    free.checked = true; change(t, free)
    cod.checked = true; change(t, cod)
    bacs.checked = true; change(t, bacs)
    cod.checked = true; change(t, cod)
    await flush()
    expect(tracks(t.calls).map((c) => c[0])).toEqual(['AddShippingInfo', 'AddPaymentInfo', 'AddPaymentInfo'])
    expect(tracks(t.calls)[0][1]).toEqual(CHECKOUT)
  })

  it('never sends the default rate or payment method on page view, only when the order is placed', async () => {
    const t = load({ config: cfg({ checkout: CHECKOUT }), html: CLASSIC, jquery: true })
    t.d.querySelector('[name="payment_method"][value="bacs"]').checked = true
    await flush()
    t.$.trigger('updated_checkout')
    await flush()
    expect(tracks(t.calls)).toEqual([])
    const form = t.d.querySelector('form.checkout')
    form.dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true }))
    form.dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true }))
    await flush()
    expect(tracks(t.calls)).toEqual([['AddShippingInfo', CHECKOUT], ['AddPaymentInfo', CHECKOUT]])
  })

  it('does nothing on checkout inputs without checkout config', async () => {
    const t = load({ html: CLASSIC, jquery: true })
    await flush()
    t.$.trigger('updated_checkout')
    const cod = t.d.querySelector('[name="payment_method"]')
    cod.checked = true; change(t, cod)
    await flush()
    expect(tracks(t.calls)).toEqual([])
  })

  it('identifies from allowlisted billing fields with shipping fallback, no alias', async () => {
    const t = load({ config: cfg({ checkout: CHECKOUT }), html: CLASSIC })
    await flush()
    const email = t.d.getElementById('billing_email')
    change(t, t.d.getElementById('billing_first_name'))
    await flush()
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([])
    email.value = 'ann@x.fr'
    change(t, email)
    change(t, t.d.getElementById('other'))
    await flush()
    expect(t.calls.filter((c) => c[0] !== 'track')).toEqual([
      ['identify', { email: 'ann@x.fr', first_name: 'Ann', city: 'Paris', country: 'FR', postal_code: '75001' }],
    ])
    change(t, email)
    await flush()
    expect(t.calls.filter((c) => c[0] === 'identify').length).toBe(1)
  })
})

describe('blocks checkout', () => {
  const setup = () => {
    const t = load({ config: cfg({ checkout: CHECKOUT }), wpData: true, html: '<div class="wp-block-woocommerce-checkout"><input id="phone"></div>' })
    const st = { rates: [{ shipping_rates: [{ rate_id: 'flat:1', selected: true }, { rate_id: 'free:2', selected: false }] }], pay: '', busy: false }
    st.customer = { billingAddress: { email: '', phone: '+33 6 12 34 56 78', first_name: 'Bo', postcode: '' }, shippingAddress: { postcode: '69001', country: 'FR' } }
    t.data.stores['wc/store/cart'] = { getCartData: () => ({}), getShippingRates: () => st.rates, getCustomerData: () => st.customer }
    t.data.stores['wc/store/payment'] = { getActivePaymentMethod: () => st.pay }
    t.data.stores['wc/store/checkout'] = { isProcessing: () => st.busy }
    return { t, st }
  }

  it('sends shipping and payment only when the shopper changes them, and identifies when the order is placed', async () => {
    const { t, st } = setup()
    await flush()
    t.data.fire()
    st.pay = 'stripe'
    t.data.fire()
    t.data.fire()
    expect(tracks(t.calls)).toEqual([])
    st.pay = 'paypal'
    t.data.fire()
    t.data.fire()
    st.rates = [{ shipping_rates: [{ rate_id: 'flat:1', selected: false }, { rate_id: 'free:2', selected: true }] }]
    t.data.fire()
    await flush(1100)
    expect(tracks(t.calls).map((c) => c[0])).toEqual(['AddPaymentInfo', 'AddShippingInfo'])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([])
    st.busy = true
    t.data.fire()
    await flush()
    expect(tracks(t.calls).map((c) => c[0])).toEqual(['AddPaymentInfo', 'AddShippingInfo'])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([
      ['identify', { phone: '+33 6 12 34 56 78', first_name: 'Bo', country: 'FR', postal_code: '69001' }],
    ])
  })

  it('does not send a default rate Woo picks after an address change', async () => {
    const { t, st } = setup()
    await flush()
    t.data.fire()
    st.rates = [{ shipping_rates: [{ rate_id: 'flat:4', selected: true }, { rate_id: 'free:5', selected: false }] }]
    t.data.fire()
    await flush()
    expect(tracks(t.calls)).toEqual([])
    st.busy = true
    t.data.fire()
    await flush()
    expect(tracks(t.calls).map((c) => c[0])).toEqual(['AddShippingInfo'])
  })

  it('identifies when a checkout field is left, not while the shopper types', async () => {
    const { t, st } = setup()
    st.customer.billingAddress.phone = '+33 6 12'
    await flush()
    t.data.fire()
    await flush(1100)
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([])
    st.customer.billingAddress.phone = '+33 6 12 34 56 78'
    t.d.getElementById('phone').dispatchEvent(new t.w.FocusEvent('focusout', { bubbles: true }))
    await flush()
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([
      ['identify', { phone: '+33 6 12 34 56 78', first_name: 'Bo', country: 'FR', postal_code: '69001' }],
    ])
  })

  it('sends the default payment method when the order is placed without a change', async () => {
    const { t, st } = setup()
    st.pay = 'stripe'
    await flush()
    t.data.fire()
    st.busy = true
    t.data.fire()
    t.data.fire()
    await flush()
    expect(tracks(t.calls)).toEqual([['AddShippingInfo', CHECKOUT], ['AddPaymentInfo', CHECKOUT]])
  })
})

describe('Subscribe', () => {
  const submit = (t, sel) => t.d.querySelector(sel).dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true }))

  it('tracks Subscribe + identify for a newsletter form, once per email', async () => {
    const t = load({ html: '<form id="footer-news"><input type="email" name="email" value="n@x.io"><input type="tel" name="phone" value="0412 345 678"></form><form id="f2"><input name="EMAIL" value="n@x.io"></form>' })
    await flush()
    submit(t, '#footer-news')
    submit(t, '#f2')
    await flush()
    expect(tracks(t.calls)).toEqual([['Subscribe', { sourceId: 'footer-news' }]])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'n@x.io', phone: '0412 345 678' }], ['identify', { email: 'n@x.io' }]])
  })

  it('uses sourceId "form" without an id and ignores invalid emails', async () => {
    const t = load({ html: '<form class="a"><input type="email" value="bad"></form><form class="b"><input type="email" value="ok@x.io"></form>' })
    await flush()
    submit(t, '.a')
    submit(t, '.b')
    await flush()
    expect(tracks(t.calls)).toEqual([['Subscribe', { sourceId: 'form' }]])
  })

  it.each([
    ['password field', '<form><input type="email" value="a@x.io"><input type="password"></form>'],
    ['checkout', '<form class="checkout woocommerce-checkout"><input type="email" value="a@x.io"></form>'],
    ['woo login', '<form class="woocommerce-form-login"><input type="email" value="a@x.io"></form>'],
    ['woo register', '<form class="woocommerce-form-register"><input type="email" value="a@x.io"></form>'],
    ['comment', '<form id="commentform"><input type="email" value="a@x.io"></form>'],
    ['search', '<form role="search"><input type="email" value="a@x.io"></form>'],
    ['search input', '<form><input name="s"><input type="email" value="a@x.io"></form>'],
    ['lost password', '<form class="woocommerce-ResetPassword"><input type="email" value="a@x.io"></form>'],
    ['edit account', '<form class="woocommerce-EditAccountForm edit-account"><input type="email" value="a@x.io"></form>'],
    ['wishlist share', '<div class="yith-wcwl-share"><form class="wishlist-share"><input type="email" value="a@x.io"></form></div>'],
    ['order tracking', '<form class="woocommerce-form-track-order"><input type="email" value="a@x.io"></form>'],
    ['cf7', '<form class="wpcf7-form"><input type="email" value="a@x.io"></form>'],
    ['wpforms', '<form class="wpforms-form wpforms-ajax-form"><input type="email" value="a@x.io"></form>'],
    ['gravity', '<div class="gform_wrapper"><form><input type="hidden" name="gform_ajax"><input type="email" value="a@x.io"></form></div>'],
    ['my account edit address', '<div class="woocommerce-MyAccount-content"><form method="post"><input type="email" name="billing_email" value="a@x.io"></form></div>'],
    ['fluent', '<form class="frm-fluent-form"><input type="email" value="a@x.io"></form>'],
    ['tell a friend', '<form><input type="email" value="a@x.io"><input name="friend_email" value="b@x.io"></form>'],
    ['gift card', '<form><input type="email" value="a@x.io"><input name="recipient_email" value="b@x.io"></form>'],
    ['referral', '<form><input name="referral_email" type="email" value="b@x.io"></form>'],
  ])('excludes %s forms', async (_, html) => {
    const t = load({ html })
    await flush()
    submit(t, 'form')
    await flush()
    expect(t.calls.filter((c) => c[1] !== 'PageView')).toEqual([])
  })

  it('ignores a submit inside a Blocks checkout', async () => {
    const t = load({ html: '<div class="wp-block-woocommerce-checkout wc-block-checkout"><form class="wc-block-components-form wc-block-checkout__form"><input type="email" value="b@x.io"></form></div>' })
    await flush()
    submit(t, 'form')
    await flush()
    expect(t.calls.filter((c) => c[1] !== 'PageView')).toEqual([])
  })

  it('a body class such as woocommerce-checkout does not exclude a footer form', async () => {
    const t = load({ html: '<form id="news"><input type="email" value="f@x.io"></form>' })
    t.d.body.className = 'woocommerce-checkout checkout'
    await flush()
    submit(t, '#news')
    await flush()
    expect(tracks(t.calls)).toEqual([['Subscribe', { sourceId: 'news' }]])
  })

  it('handles Klaviyo stepSubmit only, and identifies the phone a later step adds', async () => {
    const t = load()
    await flush()
    const fire = (detail) => t.w.dispatchEvent(new t.w.CustomEvent('klaviyoForms', { detail }))
    fire({ type: 'open', metaData: { $email: 'k@x.io' } })
    fire({ type: 'stepSubmit', metaData: { $email: 'k@x.io' } })
    fire({ type: 'stepSubmit', metaData: { $email: 'k@x.io', $phone_number: '+1 555 010 0199' } })
    fire({ type: 'stepSubmit' })
    await flush()
    expect(tracks(t.calls)).toEqual([['Subscribe', { sourceId: 'klaviyo' }]])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'k@x.io' }], ['identify', { email: 'k@x.io', phone: '+1 555 010 0199' }]])
  })

  it('handles Wisepops after-form-submit', async () => {
    let cb
    const t = load({ wisepops: (a, b, fn) => { if (a === 'listen' && b === 'after-form-submit') cb = fn } })
    await flush()
    const form = t.d.createElement('form')
    form.innerHTML = '<input name="email" value="w@x.io"><input name="phone-dialcode" value="+44"><input name="phone-number" value="7700 900123">'
    cb({ target: form })
    await flush()
    expect(tracks(t.calls)).toEqual([['Subscribe', { sourceId: 'wisepops' }]])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'w@x.io', phone: '+447700 900123' }]])
  })

  it('sends no Wisepops phone when only the dial code is set', async () => {
    let cb
    const t = load({ wisepops: (a, b, fn) => { if (a === 'listen' && b === 'after-form-submit') cb = fn } })
    await flush()
    const form = t.d.createElement('form')
    form.innerHTML = '<input name="email" value="w@x.io"><input name="phone-dialcode" value="+1"><input name="phone-number" value="">'
    cb({ target: form })
    await flush()
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'w@x.io' }]])
  })
})

describe('Lead', () => {
  it('Contact Form 7 wpcf7mailsent', async () => {
    const t = load({ html: '<form class="wpcf7-form" aria-label="Contact us"><input type="email" name="your-email" value="c@x.io"></form>' })
    await flush()
    const f = t.d.querySelector('form')
    f.dispatchEvent(new t.w.CustomEvent('wpcf7mailsent', { bubbles: true, detail: { contactFormId: 12 } }))
    await flush()
    expect(tracks(t.calls)).toEqual([['Lead', { name: 'Contact us', category: 'contact-form-7' }]])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'c@x.io' }]])
  })

  it('WPForms, Gravity Forms and Fluent Forms via jQuery events', async () => {
    const t = load({
      jquery: true,
      html: '<form class="wpforms-form" data-formid="5"><input type="email" value="w@x.io"></form><form class="frm-fluent-form" data-form_id="8"><input type="tel" name="phone" value="555 0100 22"></form>',
    })
    await flush()
    t.$.trigger('wpformsAjaxSubmitSuccess', t.d.querySelector('.wpforms-form'))
    t.$.trigger('gform_confirmation_loaded', null, 3)
    t.$.trigger('fluentform_submission_success', t.d.querySelector('.frm-fluent-form'))
    await flush()
    expect(tracks(t.calls)).toEqual([
      ['Lead', { name: '5', category: 'wpforms' }],
      ['Lead', { name: '3', category: 'gravity-forms' }],
      ['Lead', { name: '8', category: 'fluent-forms' }],
    ])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'w@x.io' }], ['identify', { phone: '555 0100 22' }]])
  })

  it('Gravity Forms uses the email captured at submit', async () => {
    const t = load({ jquery: true, html: '<div class="gform_wrapper"><form id="gform_3"><input type="hidden" name="gform_ajax"><input type="email" value="g@x.io"></form></div>' })
    await flush()
    t.d.querySelector('form').dispatchEvent(new t.w.Event('submit', { bubbles: true }))
    t.d.querySelector('.gform_wrapper').innerHTML = 'Thanks'
    t.$.trigger('gform_confirmation_loaded', null, 3)
    await flush()
    expect(tracks(t.calls)).toEqual([['Lead', { name: '3', category: 'gravity-forms' }]])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'g@x.io' }]])
  })
})

describe('Lead on a page reload', () => {
  const submit = (t, sel) => t.d.querySelector(sel).dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true }))

  it('sends Lead on submit for Gravity Forms and WPForms that reload the page', async () => {
    const t = load({
      html: '<div class="gform_wrapper"><form id="gform_4"><input type="hidden" name="gform_target_page_number_4" value="0"><input type="email" value="g@x.io"></form></div>' +
        '<form class="wpforms-form" data-formid="6"><input type="email" value="w@x.io"></form>',
    })
    await flush()
    submit(t, '#gform_4')
    submit(t, '.wpforms-form')
    await flush()
    expect(tracks(t.calls)).toEqual([
      ['Lead', { name: '4', category: 'gravity-forms' }],
      ['Lead', { name: '6', category: 'wpforms' }],
    ])
    expect(t.calls.filter((c) => c[0] === 'identify')).toEqual([['identify', { email: 'g@x.io' }], ['identify', { email: 'w@x.io' }]])
  })

  it('sends one Lead per form and contact, however often a failed submit is retried', async () => {
    const t = load({ html: '<form class="wpforms-form" data-formid="6"><input type="email" value="w@x.io"></form>' })
    await flush()
    submit(t, '.wpforms-form')
    submit(t, '.wpforms-form')
    t.d.querySelector('input').value = 'v@x.io'
    submit(t, '.wpforms-form')
    await flush()
    expect(tracks(t.calls)).toEqual([['Lead', { name: '6', category: 'wpforms' }], ['Lead', { name: '6', category: 'wpforms' }]])
  })

  it('skips the Next step of a multi-page Gravity form and AJAX forms', async () => {
    const t = load({
      html: '<div class="gform_wrapper"><form id="gform_4"><input type="hidden" name="gform_target_page_number_4" value="2"><input type="email" value="g@x.io"></form></div>' +
        '<form class="wpforms-form wpforms-ajax-form" data-formid="6"><input type="email" value="w@x.io"></form>',
    })
    await flush()
    submit(t, '#gform_4')
    submit(t, '.wpforms-form')
    await flush()
    expect(tracks(t.calls)).toEqual([])
  })
})

describe('WP Consent API', () => {
  // The PHP loader is wrapped in window.blotoutLoadQinto only when the consent switch is on and the API is active.
  const gated = (allowed, qinto = qintoMock()) => (w) => {
    w.blotoutLoadQinto = () => { w.qinto = qinto.q }
    w.wp_has_consent = (c) => c === 'marketing' && allowed.value
  }

  it('loads q.js and sends nothing until marketing is allowed, then everything', async () => {
    const allowed = { value: false }
    const qinto = qintoMock()
    const t = load({ config: cfg({ events: [pe('ViewContent', {})] }), noQinto: true, qinto, cookie: '', before: gated(allowed, qinto) })
    await flush()
    expect(t.w.qinto).toBeUndefined()
    expect(t.fetchCalls).toEqual([])
    expect(qinto.calls).toEqual([])

    t.d.dispatchEvent(new t.w.CustomEvent('wp_listen_for_consent_change', { detail: { statistics: 'allow' } }))
    await flush()
    expect(t.w.qinto).toBeUndefined()

    allowed.value = true
    t.d.dispatchEvent(new t.w.CustomEvent('wp_listen_for_consent_change', { detail: { marketing: 'allow' } }))
    t.d.dispatchEvent(new t.w.CustomEvent('wp_listen_for_consent_change', { detail: { marketing: 'allow' } }))
    await flush()
    expect(tracks(qinto.calls)).toEqual([['ViewContent', {}]])
    expect(pageViews(qinto.calls).length).toBe(1)
    expect(t.fetchCalls.length).toBe(1)
  })

  it('adds the header script to <head> only once marketing is allowed', async () => {
    const allowed = { value: false }
    const qinto = qintoMock()
    const added = []
    const t = load({
      noQinto: true,
      qinto,
      before: (w) => {
        gated(allowed, qinto)(w)
        w.blotoutHeaderScript = 'var dataLayer = [];'
        const append = w.document.head.appendChild.bind(w.document.head)
        w.document.head.appendChild = (node) => { added.push(node); return append(node) }
      },
    })
    await flush()
    expect(added).toEqual([])

    allowed.value = true
    t.d.dispatchEvent(new t.w.CustomEvent('wp_listen_for_consent_change', { detail: { marketing: 'allow' } }))
    await flush()
    const scripts = added.filter((node) => node.tagName === 'SCRIPT')
    expect(scripts.map((node) => node.text)).toEqual(['var dataLayer = [];'])
    expect(t.w.blotoutHeaderScript).toBeNull()
  })

  it('waits for a late consent region before the first check', async () => {
    const allowed = { value: true }
    const qinto = qintoMock()
    const t = load({
      config: cfg({ events: [pe('Search', {})] }),
      noQinto: true,
      qinto,
      before: (w) => {
        gated(allowed, qinto)(w)
        w.waitfor_consent_hook = true
      },
    })
    await flush()
    expect(t.w.qinto).toBeUndefined()

    allowed.value = false
    t.w.wp_consent_type = 'optin'
    t.d.dispatchEvent(new t.w.Event('wp_consent_type_defined'))
    await flush()
    expect(t.w.qinto).toBeUndefined()

    allowed.value = true
    t.d.dispatchEvent(new t.w.CustomEvent('wp_listen_for_consent_change', { detail: { marketing: 'allow' } }))
    await flush()
    expect(tracks(qinto.calls)).toEqual([['Search', {}]])
  })

  it('waits when the loader is wrapped but the consent script has not run yet', async () => {
    const qinto = qintoMock()
    const t = load({ config: cfg({ events: [pe('Search', {})] }), noQinto: true, qinto, before: (w) => { w.blotoutLoadQinto = () => { w.qinto = qinto.q } } })
    await flush()
    expect(t.w.qinto).toBeUndefined()

    t.w.wp_has_consent = (c) => c === 'marketing'
    t.d.dispatchEvent(new t.w.CustomEvent('wp_listen_for_consent_change', { detail: { marketing: 'allow' } }))
    await flush()
    expect(tracks(qinto.calls)).toEqual([['Search', {}]])
  })

  it('starts at once when marketing is already allowed', async () => {
    const qinto = qintoMock()
    const t = load({ config: cfg({ events: [pe('Search', {})] }), noQinto: true, qinto, before: gated({ value: true }, qinto) })
    await flush()
    expect(tracks(t.calls)).toEqual([['Search', {}]])
  })

  it('ignores the API when the merchant switched consent off (loader not wrapped)', async () => {
    const t = load({ config: cfg({ events: [pe('Search', {})] }), before: (w) => { w.wp_has_consent = () => false } })
    await flush()
    expect(tracks(t.calls)).toEqual([['Search', {}]])
  })
})

describe('size', () => {
  it('keeps each script small and a store page under 7.5 KB gzipped', async () => {
    const { readFileSync } = await import('node:fs')
    const { gzipSync } = await import('node:zlib')
    const gzipped = (name) => gzipSync(readFileSync(new URL(`../../assets/js/${name}.js`, import.meta.url))).length
    const storePage = ['blotout-core', 'blotout-page', 'blotout-forms', 'blotout-cart'].map(gzipped)
    storePage.concat(gzipped('blotout-checkout')).forEach((size) => expect(size).toBeLessThan(3072))
    expect(storePage.reduce((a, b) => a + b, 0)).toBeLessThan(7680)
  })
})
