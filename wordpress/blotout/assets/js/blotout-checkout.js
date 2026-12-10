/**
 * Blotout checkout events: AddShippingInfo, AddPaymentInfo and the shopper's details as they type.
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

    // AddPaymentInfo: a change of method, or placing the order with the default one.
    core.listen(document, 'submit', function (event) {
      if (event.target.matches('form.checkout')) {
        sendChosen('payment_method')
      }
    })

    if (window.jQuery) {
      window.jQuery(document).on('updated_checkout', core.safe(function () {
        sendChosen('shipping_method')
      }))
    }
  }

  // Block checkout: read the WooCommerce Blocks stores on every update.
  function watchBlockCheckout(data) {
    let previousPaymentMethod
    let detailsTimer

    data.subscribe(core.safe(function () {
      const cart = core.selectStore('wc/store/cart')
      if (!cart) {
        return
      }

      const shippingPackages = cart.getShippingRates ? cart.getShippingRates() : []
      shippingPackages.forEach(function (shippingPackage) {
        (shippingPackage.shipping_rates || []).forEach(function (rate) {
          if (rate.selected) {
            sendStep('AddShippingInfo', rate.rate_id)
          }
        })
      })

      // AddPaymentInfo: a change of method, or placing the order with the default one.
      const payment = core.selectStore('wc/store/payment')
      const paymentMethod = payment && payment.getActivePaymentMethod()
      if (previousPaymentMethod && paymentMethod !== previousPaymentMethod) {
        sendStep('AddPaymentInfo', paymentMethod)
      }
      previousPaymentMethod = paymentMethod
      const checkout = core.selectStore('wc/store/checkout')
      if (checkout && checkout.isProcessing()) {
        sendStep('AddPaymentInfo', paymentMethod)
      }

      const customer = cart.getCustomerData ? cart.getCustomerData() : null
      if (!customer) {
        return
      }
      // The store updates on every keystroke: identify once typing settles.
      clearTimeout(detailsTimer)
      detailsTimer = setTimeout(core.safe(function () {
        const billing = customer.billingAddress || {}
        const shipping = customer.shippingAddress || {}
        core.identify(readDetails(function (field) {
          return billing[field] || shipping[field]
        }))
      }), 1000)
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
