/**
 * Blotout checkout events: AddShippingInfo, AddPaymentInfo and the shopper's details once each field is filled in.
 * Works with the classic and the block checkout. Loaded only on a checkout page with items.
 * Data: window.blotoutCheckout (the cart: currency, value, contents).
 */
(function () {
  'use strict'

  const core = window.blotoutCore
  const checkoutCart = window.blotoutCheckout
  if (!core || !checkoutCart) {
    return
  }

  const STEP_EVENTS = { shipping_method: 'AddShippingInfo', payment_method: 'AddPaymentInfo' }
  const DETAIL_FIELDS = ['email', 'phone', 'first_name', 'last_name', 'city', 'state', 'country', 'postcode']

  // Each step is sent once per chosen value (e.g. once per shipping rate).
  const sentSteps = {}
  function sendStep(eventName, chosenValue) {
    if (!chosenValue || sentSteps[eventName + chosenValue]) {
      return
    }
    sentSteps[eventName + chosenValue] = true
    core.track(eventName, checkoutCart)
  }

  // Shopper details from a field reader; postcode is sent as postal_code.
  function readDetails(readField) {
    const details = {}
    DETAIL_FIELDS.forEach(function (field) {
      details[field === 'postcode' ? 'postal_code' : field] = readField(field)
    })
    return details
  }

  function fieldValue(selector) {
    const field = document.querySelector(selector)
    return field ? String(field.value || '').trim() : ''
  }

  // Classic checkout: the shipping and payment radios and the billing/shipping inputs.
  function watchClassicCheckout() {
    function sendChosen(inputName) {
      document.querySelectorAll('[name^="' + inputName + '"]').forEach(function (input) {
        if (input.type !== 'radio' || input.checked) {
          sendStep(STEP_EVENTS[inputName], input.value)
        }
      })
    }

    core.listen(document, 'change', function (event) {
      const name = event.target.name || ''
      const id = event.target.id || ''
      if (name.startsWith('shipping_method')) {
        sendChosen('shipping_method')
      }
      if (name === 'payment_method') {
        sendChosen('payment_method')
      }
      if (/^(billing|shipping)_/.test(id)) {
        core.identify(readDetails(function (field) {
          return fieldValue('#billing_' + field) || fieldValue('#shipping_' + field)
        }))
      }
    })

    // A change of rate or method, or placing the order with the default one.
    core.listen(document, 'submit', function (event) {
      if (event.target.matches('form.checkout')) {
        sendChosen('shipping_method')
        sendChosen('payment_method')
      }
    })
  }

  // Every offered rate, as [id, selected].
  function shippingRates(cart) {
    const rates = []
    const shippingPackages = cart.getShippingRates ? cart.getShippingRates() : []
    shippingPackages.forEach(function (shippingPackage) {
      (shippingPackage.shipping_rates || []).forEach(function (rate) {
        rates.push([rate.rate_id, rate.selected])
      })
    })
    return rates
  }

  function identifyFromStore() {
    const cart = core.selectStore('wc/store/cart')
    const customer = cart && cart.getCustomerData ? cart.getCustomerData() : null
    if (!customer) {
      return
    }
    const billing = customer.billingAddress || {}
    const shipping = customer.shippingAddress || {}
    core.identify(readDetails(function (field) {
      return billing[field] || shipping[field]
    }))
  }

  // Block checkout: read the WooCommerce Blocks stores on every update.
  function watchBlockCheckout(data) {
    let previousRates = []
    let previousPaymentMethod

    // The store updates on every keystroke: identify when a field is left, not while typing.
    core.listen(document, 'focusout', function (event) {
      if (event.target.closest && event.target.closest('.wp-block-woocommerce-checkout, .wc-block-checkout')) {
        setTimeout(core.safe(identifyFromStore), 0)
      }
    })

    data.subscribe(core.safe(function () {
      const cart = core.selectStore('wc/store/cart')
      if (!cart) {
        return
      }
      const checkout = core.selectStore('wc/store/checkout')
      const placing = Boolean(checkout && checkout.isProcessing())

      // AddShippingInfo: the shopper picks another offered rate, or places the order with the default one.
      // A default Woo picks after an address change was never offered before, so it waits for the order.
      const rates = shippingRates(cart)
      rates.forEach(function (rate) {
        const before = previousRates.find(function (previous) {
          return previous[0] === rate[0]
        })
        if (rate[1] && (placing || (before && !before[1]))) {
          sendStep('AddShippingInfo', rate[0])
        }
      })
      previousRates = rates

      // AddPaymentInfo: a change of method, or placing the order with the default one.
      const payment = core.selectStore('wc/store/payment')
      const paymentMethod = payment && payment.getActivePaymentMethod()
      if (placing || (previousPaymentMethod && paymentMethod !== previousPaymentMethod)) {
        sendStep('AddPaymentInfo', paymentMethod)
      }
      previousPaymentMethod = paymentMethod

      if (placing) {
        identifyFromStore()
      }
    }))
  }

  core.onReady(function () {
    watchClassicCheckout()
    const data = window.wp && window.wp.data
    if (data && data.subscribe) {
      watchBlockCheckout(data)
    }
  })
})()
