/**
 * Blotout page events: PageView, the page's own events (ViewContent, Search, InitiateCheckout),
 * this visitor's queued events and Purchase. Data: window.blotoutPage.
 */
(function () {
  'use strict'

  const core = window.blotoutCore
  const page = window.blotoutPage
  if (!core || !page) {
    return
  }

  const ORDERS_KEY = 'blotout_orders'
  const SYNCED_WITHOUT_ID_KEY = 'blotout_t'

  // This visitor's events, identity and order. The server already cleared them,
  // so they are sent at once, before a navigation can lose them.
  function sendVisitorData(visitor) {
    core.sendQueuedEvents(visitor.events)
    if (visitor.identify) {
      core.identify(visitor.identify.traits, visitor.identify.alias)
    }
    const purchase = visitor.purchase
    if (purchase && purchase.orderId && core.markOnce('localStorage', ORDERS_KEY, String(purchase.orderId), 20)) {
      core.track('Purchase', purchase.properties)
    }
    core.rememberCartHash()
  }

  function sendPageEvents() {
    core.track('PageView', { path: window.location.pathname, title: document.title })
    const events = Array.isArray(page.events) ? page.events : []
    events.forEach(function (event) {
      if (event) {
        core.track(event.name, event.properties)
      }
    })
  }

  // Asks the server when this browser has no visitor id yet, or the cart changed since this tab last looked.
  function syncIfNeeded() {
    const storedCartHash = core.readStorage(core.SESSION, core.CART_HASH_KEY)
    // Once per session, so a browser that blocks cookies does not POST on every page.
    const missingVisitorId = !core.readCookie('truid') && !core.readStorage(core.SESSION, SYNCED_WITHOUT_ID_KEY)
    if (missingVisitorId) {
      core.writeStorage(core.SESSION, SYNCED_WITHOUT_ID_KEY, 1)
    }
    const cartChanged = storedCartHash !== null && storedCartHash !== core.currentCartHash()
    if (missingVisitorId || cartChanged) {
      core.syncWithServer()
    } else {
      core.rememberCartHash()
    }
  }

  core.onReady(function () {
    if (page.visitor) {
      sendVisitorData(page.visitor)
    }
    core.whenIdle(function () {
      sendPageEvents()
      syncIfNeeded()
    })
  })
})()
