import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'

// The storefront scripts, in the order WordPress prints them.
const script = (name) => {
  const file = fileURLToPath(new URL(`../../assets/js/${name}.js`, import.meta.url))
  return { file, source: readFileSync(file, 'utf8') }
}
const CORE = script('blotout-core')
const PAGE = script('blotout-page')
const FORMS = script('blotout-forms')
const CART = script('blotout-cart')
const CHECKOUT = script('blotout-checkout')

export const flush = async (ms = 5) => {
  await new Promise((r) => setTimeout(r, ms))
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r))
}

// Minimal jQuery: document-level .on/.trigger, enough for the events the scripts listen to.
const fakeJQuery = (doc) => {
  const handlers = {}
  const $ = (target) => ({
    on(names, fn) {
      for (const n of names.split(' ')) (handlers[n] = handlers[n] || []).push({ target, fn })
      return this
    },
  })
  $.trigger = (name, target, ...args) => {
    for (const h of handlers[name] || []) h.fn({ type: name, target: target || doc }, ...args)
  }
  $.handlers = handlers
  return $
}

// Minimal wp.data with mutable selectors and a subscribe that tests can fire.
const fakeWpData = () => {
  const subs = []
  const stores = {}
  return {
    stores,
    select: (name) => stores[name],
    subscribe: (fn) => subs.push(fn),
    fire: () => subs.forEach((fn) => fn()),
  }
}

export const qintoMock = (overrides = {}) => {
  const calls = []
  const make = (kind) => (...args) => {
    calls.push([kind, ...args])
    return overrides[kind] ? overrides[kind](...args) : Promise.resolve()
  }
  return { calls, q: { track: make('track'), identify: make('identify'), alias: make('alias') } }
}

export const load = ({
  config = { sync: 'https://store.test/wp-json/blotout/v1/sync', woo: true, events: [], checkout: null, visitor: null },
  html = '',
  cookie = 'truid=abc',
  session = {},
  local = {},
  qinto = qintoMock(),
  jquery = false,
  wpData = false,
  wisepops,
  syncResponse = { events: [], identify: null },
  fetchImpl,
  noIdle = false,
  noBlotout = false,
  noQinto = false,
  before,
} = {}) => {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, { url: 'https://store.test/', runScripts: 'outside-only' })
  const w = dom.window
  for (const c of cookie ? cookie.split('; ') : []) w.document.cookie = c
  for (const [k, v] of Object.entries(session)) w.sessionStorage.setItem(k, v)
  for (const [k, v] of Object.entries(local)) w.localStorage.setItem(k, v)
  const fetchCalls = []
  w.fetch = fetchImpl || ((url, init) => {
    fetchCalls.push([url, init])
    return Promise.resolve({ ok: true, json: () => Promise.resolve(syncResponse) })
  })
  if (!noIdle) w.requestIdleCallback = function (cb) {
    if (this !== w) throw new TypeError('Illegal invocation')
    setTimeout(cb, 0)
  }
  // The data PHP prints before each script.
  if (!noBlotout) {
    w.blotoutSettings = { syncUrl: config.sync }
    w.blotoutPage = { events: config.events, visitor: config.visitor }
    if (config.checkout) w.blotoutCheckout = config.checkout
  }
  if (!noQinto) w.qinto = qinto.q
  const $ = jquery ? fakeJQuery(w.document) : null
  if ($) w.jQuery = $
  const data = wpData ? fakeWpData() : null
  if (data) w.wp = { data }
  if (wisepops) w.wisepops = wisepops
  if (before) before(w)
  const errors = []
  w.addEventListener('error', (e) => errors.push(e.error))
  // PHP enqueues the cart script only with WooCommerce, the checkout script only on a checkout with items.
  const scripts = [CORE, PAGE, FORMS]
  if (config.woo) scripts.push(CART)
  if (config.checkout) scripts.push(CHECKOUT)
  for (const { file, source } of scripts) new vm.Script(source, { filename: file }).runInContext(dom.getInternalVMContext())
  return { w, d: w.document, calls: qinto.calls, fetchCalls, $, data, errors, session: () => w.sessionStorage, local: () => w.localStorage }
}

// Every page sends one PageView; most tests are about the other events, so it is listed apart.
export const tracks = (calls) => calls.filter((c) => c[0] === 'track' && c[1] !== 'PageView').map((c) => [c[1], c[2]])
export const pageViews = (calls) => calls.filter((c) => c[0] === 'track' && c[1] === 'PageView').map((c) => c[2])
