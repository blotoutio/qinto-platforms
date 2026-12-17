/**
 * Blotout core: the helpers the other Blotout scripts share, the /sync call and the consent wait.
 * Loaded on every page, before the other Blotout scripts. Never throws.
 */
(function () {
  'use strict'

  const settings = window.blotoutSettings
  if (!settings) {
    return
  }

  const SESSION = 'sessionStorage'
  const SEEN_EVENTS_KEY = 'blotout_seen'
  const CART_HASH_KEY = 'blotout_h'
  const IDENTITY_KEY = 'blotout_id'
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  const CONSENT_CHANGE_EVENT = 'wp_listen_for_consent_change'

  function ignore() {}

  // Wraps a function so an error in it never breaks the store page.
  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments)
      } catch (error) {
        return undefined
      }
    }
  }

  // Runs a function when the browser is idle, so it never slows the page down.
  function whenIdle(fn) {
    const task = safe(fn)
    if (window.requestIdleCallback) {
      window.requestIdleCallback(task, { timeout: 2000 })
    } else {
      setTimeout(task, 1)
    }
  }

  function listen(target, eventName, handler) {
    target.addEventListener(eventName, safe(handler), { capture: true, passive: true })
  }

  function isEmail(value) {
    return EMAIL_PATTERN.test(value || '')
  }

  function readStorage(area, key) {
    try {
      return JSON.parse(window[area].getItem(key))
    } catch (error) {
      return null
    }
  }

  function writeStorage(area, key, value) {
    try {
      window[area].setItem(key, JSON.stringify(value))
    } catch (error) {
      // Storage is full or blocked: markOnce still remembers in memory.
    }
  }

  // Remembers an item in a capped list; returns false if it was already there.
  const rememberedInMemory = new Set()
  function markOnce(area, key, item, limit) {
    const stored = readStorage(area, key)
    const list = Array.isArray(stored) ? stored : []
    if (rememberedInMemory.has(key + item) || list.includes(item)) {
      return false
    }
    rememberedInMemory.add(key + item)
    writeStorage(area, key, list.concat(item).slice(-limit))
    return true
  }

  // A short, stable fingerprint of a text (djb2).
  function hashText(text) {
    let hash = 5381
    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
    }
    return (hash >>> 0).toString(36)
  }

  function readCookie(name) {
    const match = document.cookie.match('(?:^|; )' + name + '=([^;]*)')
    return match ? match[1] : ''
  }

  // WooCommerce changes this cookie whenever the cart changes.
  function currentCartHash() {
    return readCookie('woocommerce_cart_hash')
  }

  function rememberCartHash() {
    writeStorage(SESSION, CART_HASH_KEY, currentCartHash())
  }

  function cartHashChanged() {
    return readStorage(SESSION, CART_HASH_KEY) !== currentCartHash()
  }

  // Calls window.qinto; always returns a promise, even when qinto throws.
  function callQinto(method, ...args) {
    try {
      return Promise.resolve(window.qinto[method](...args))
    } catch (error) {
      return Promise.reject(error)
    }
  }

  function track(eventName, properties) {
    if (eventName) {
      callQinto('track', eventName, properties).catch(ignore)
    }
  }

  // Server-queued events, each sent once per tab.
  function sendQueuedEvents(events) {
    if (!Array.isArray(events)) {
      return
    }
    events.forEach(function (event) {
      if (!event || !event.name) {
        return
      }
      if (!event.id || markOnce(SESSION, SEEN_EVENTS_KEY, event.id, 50)) {
        track(event.name, event.properties)
      }
    })
  }

  // Once per details in this tab; aliases after identify.
  function identify(traits, aliases) {
    const cleanTraits = {}
    Object.keys(traits || {}).forEach(function (key) {
      const value = traits[key] == null ? '' : String(traits[key]).trim()
      if (value && (key !== 'email' || isEmail(value))) {
        cleanTraits[key] = value
      }
    })
    // Under 7 digits: half-typed, shared by many visitors.
    if (String(cleanTraits.phone).replace(/\D/g, '').length < 7) {
      delete cleanTraits.phone
    }
    if (!cleanTraits.email && !cleanTraits.phone) {
      return
    }

    const aliasList = Array.isArray(aliases) ? aliases : []
    const sortedTraits = Object.keys(cleanTraits).sort().map(function (key) {
      return [key, cleanTraits[key]]
    })
    const fingerprint = hashText(JSON.stringify([sortedTraits, aliasList]))
    if (readStorage(SESSION, IDENTITY_KEY) === fingerprint) {
      return
    }
    writeStorage(SESSION, IDENTITY_KEY, fingerprint)

    callQinto('identify', cleanTraits).then(function () {
      return aliasList.reduce(function (previous, alias) {
        return previous.then(function () {
          return callQinto('alias', alias).catch(ignore)
        })
      }, Promise.resolve())
    }, ignore)
  }

  // Sends the server's events and identity.
  function deliver(response) {
    if (!response) {
      return
    }
    sendQueuedEvents(response.events)
    if (response.identify) {
      identify(response.identify.traits, response.identify.alias)
    }
    rememberCartHash()
  }

  // The hash is saved first, so a cart refetch meanwhile does not sync again.
  function syncWithServer() {
    rememberCartHash()
    try {
      fetch(settings.syncUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
        .then(function (response) {
          return response.ok ? response.json() : null
        })
        .then(safe(deliver))
        .catch(ignore)
    } catch (error) {
      // fetch is missing or blocked: the next page tries again.
    }
  }

  // A WooCommerce Blocks data store, or nothing.
  function selectStore(name) {
    try {
      return window.wp.data.select(name)
    } catch (error) {
      return undefined
    }
  }

  // Consent: PHP wraps Qinto's loader and the header script; nothing starts until marketing is allowed.
  const waitingFeatures = []
  let started = false

  function marketingAllowed() {
    // Wrapped, but the consent script has not run yet: wait.
    return typeof window.blotoutLoadQinto !== 'function' || (typeof window.wp_has_consent === 'function' && window.wp_has_consent('marketing'))
  }

  function runFeature(feature) {
    if (window.qinto) {
      safe(feature)()
    }
  }

  function startFeatures() {
    if (typeof window.blotoutLoadQinto === 'function') {
      const loadQinto = window.blotoutLoadQinto
      window.blotoutLoadQinto = null
      loadQinto()
    }
    // A real <script>, so the header script's top-level names stay global.
    if (typeof window.blotoutHeaderScript === 'string') {
      const headerScript = document.createElement('script')
      headerScript.text = window.blotoutHeaderScript
      window.blotoutHeaderScript = null
      document.head.appendChild(headerScript)
    }
    started = true
    waitingFeatures.splice(0).forEach(runFeature)
  }

  const startOnConsent = safe(function () {
    if (marketingAllowed()) {
      document.removeEventListener(CONSENT_CHANGE_EVENT, startOnConsent)
      startFeatures()
    }
  })

  // Each Blotout script hands its start function here.
  function onReady(feature) {
    if (started) {
      runFeature(feature)
    } else {
      waitingFeatures.push(feature)
    }
  }

  window.blotoutCore = {
    SESSION,
    CART_HASH_KEY,
    safe,
    whenIdle,
    listen,
    isEmail,
    readStorage,
    writeStorage,
    markOnce,
    hashText,
    readCookie,
    currentCartHash,
    rememberCartHash,
    cartHashChanged,
    track,
    sendQueuedEvents,
    identify,
    deliver,
    syncWithServer,
    selectStore,
    onReady,
  }

  const firstConsentCheck = safe(function () {
    if (marketingAllowed()) {
      startFeatures()
    } else {
      document.addEventListener(CONSENT_CHANGE_EVENT, startOnConsent)
    }
  })

  // A consent plugin that sets the region late: wp_has_consent() says yes until it is set.
  if (window.waitfor_consent_hook && !window.wp_consent_type && typeof window.blotoutLoadQinto === 'function') {
    document.addEventListener('wp_consent_type_defined', firstConsentCheck, { once: true })
  } else {
    firstConsentCheck()
  }
})()
