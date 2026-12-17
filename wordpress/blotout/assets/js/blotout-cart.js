/**
 * Blotout cart events: AddToCart and RemoveFromCart from the classic cart, the block cart
 * and any other add-to-cart button. Loaded only with WooCommerce.
 */
(function () {
  'use strict'

  const core = window.blotoutCore
  if (!core) {
    return
  }

  // The cart may have changed outside our channels (e.g. a block or theme button).
  // Once things settle, ask the server if the cart hash moved or the server surely has new events.
  let syncTimer
  let serverHasEvents = false
  function cartMayHaveChanged() {
    clearTimeout(syncTimer)
    syncTimer = setTimeout(function () {
      core.whenIdle(function () {
        if (serverHasEvents || core.cartHashChanged()) {
          serverHasEvents = false
          core.syncWithServer()
        }
      })
    }, 300)
  }

  // A change the Store API made: some WooCommerce versions leave the cart hash cookie as it was.
  function cartChangedOnServer() {
    serverHasEvents = true
    cartMayHaveChanged()
  }

  // Classic WooCommerce AJAX replies carry our events in fragments.blotout.
  // Only same-origin wc-ajax replies; sent at once, as a redirect may follow.
  function readFragments(_event, request, options) {
    const url = new URL(options.url, window.location.href)
    if (url.origin !== window.location.origin || !/[?&]wc-ajax=/.test(url.search)) {
      return
    }
    let reply = request.responseJSON
    const text = request.responseText
    if (!reply && text && text[0] === '{') {
      reply = JSON.parse(text)
    }
    const fragment = reply && reply.fragments && reply.fragments.blotout
    if (fragment) {
      core.deliver(JSON.parse(fragment))
    }
  }

  function watchClassicCart(jQuery) {
    jQuery(document).on('added_to_cart removed_from_cart', cartMayHaveChanged)
    jQuery(document).on('ajaxComplete', core.safe(readFragments))
    jQuery(document).on('updated_cart_totals', core.safe(function () {
      core.whenIdle(core.syncWithServer)
    }))
  }

  // The block cart's Store API shows our queue in extensions.blotout. Each new list is sent,
  // then drained with /sync (debounced with the cart events), or another tab would resend it.
  function watchBlockCart(data) {
    let lastExtension
    data.subscribe(core.safe(function () {
      const cart = core.selectStore('wc/store/cart')
      const cartData = cart && cart.getCartData && cart.getCartData()
      const extension = cartData && cartData.extensions && cartData.extensions.blotout
      if (!extension || extension === lastExtension) {
        return
      }
      lastExtension = extension
      core.sendQueuedEvents(extension.events)
      if (extension.events && extension.events.length) {
        cartChangedOnServer()
      } else {
        core.rememberCartHash()
      }
    }))
  }

  let watchingBlockCart = false
  function startBlockCart() {
    const data = window.wp && window.wp.data
    if (!watchingBlockCart && data && data.subscribe) {
      watchingBlockCart = true
      watchBlockCart(data)
    }
    return watchingBlockCart
  }

  // Some block carts (e.g. the mini-cart on older WooCommerce) load wp.data only when opened:
  // look again shortly after each click until it is there.
  function startBlockCartWhenLoaded() {
    if (startBlockCart()) {
      return
    }
    function lookAgain() {
      [0, 500, 2000].forEach(function (delay) {
        setTimeout(core.safe(function () {
          if (startBlockCart()) {
            document.removeEventListener('click', lookAgain, true)
          }
        }), delay)
      })
    }
    document.addEventListener('click', lookAgain, true)
  }

  core.onReady(function () {
    document.body.addEventListener('wc-blocks_added_to_cart', cartMayHaveChanged)
    document.body.addEventListener('wc-blocks_removed_from_cart', cartMayHaveChanged)
    if (window.jQuery) {
      watchClassicCart(window.jQuery)
    }
    startBlockCartWhenLoaded()
    // The Interactivity API cart (e.g. the mini-cart on newer WooCommerce) announces each change it makes.
    window.addEventListener('wc-blocks_store_sync_required', core.safe(function (event) {
      if (event.detail && event.detail.type === 'from_iAPI') {
        cartChangedOnServer()
      }
    }))
  })
})()
