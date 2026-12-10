/**
 * Blotout form events: Subscribe for newsletter forms and Klaviyo or Wisepops popups,
 * Lead for contact forms (Contact Form 7, WPForms, Gravity Forms, Fluent Forms).
 */
(function () {
  'use strict'

  const core = window.blotoutCore
  if (!core) {
    return
  }

  // Forms that are never a newsletter: checkout, sign-in, account, comments, search,
  // order tracking, and the contact forms that send Lead instead.
  const NOT_NEWSLETTER_FORMS = [
    '.checkout',
    '.wc-block-checkout',
    '.wp-block-woocommerce-checkout',
    '.wc-block-components-form',
    '.woocommerce-form-login',
    '.woocommerce-form-register',
    '.woocommerce-EditAccountForm',
    '[class*=wishlist]',
    '#loginform',
    '#registerform',
    '#lostpasswordform',
    '#commentform',
    '.comment-form',
    '.search-form',
    '[role=search]',
    '.woocommerce-product-search',
    '.woocommerce-ResetPassword',
    '.woocommerce-form-track-order',
    '.wpcf7-form',
    '.wpforms-form',
    '.gform_wrapper form',
    '.fluent_form',
    '.frm-fluent-form',
  ].join(',')

  // A search box, or someone else's email (tell a friend, gift card, referral).
  const NOT_SHOPPER_FIELDS = '[name=s],[name*=friend],[name*=recipient],[name*=referr]'
  const EMAIL_FIELDS = 'input[type=email],input[name*=email],input[name*=EMAIL]'
  const PHONE_FIELDS = 'input[type=tel],input[name*=phone]'
  const WISEPOPS_TRIES = 10

  function fieldValue(form, selector) {
    const field = form && form.querySelector(selector)
    return field ? String(field.value || '').trim() : ''
  }

  function readContact(form) {
    return { email: fieldValue(form, EMAIL_FIELDS), phone: fieldValue(form, PHONE_FIELDS) }
  }

  // Once per email or phone in this tab.
  function subscribe(source, email, phone) {
    if (!core.isEmail(email) && !phone) {
      return
    }
    if (!core.markOnce(core.SESSION, 'blotout_seen', 's' + core.hashText(email || phone), 50)) {
      return
    }
    core.track('Subscribe', { sourceId: source })
    core.identify({ email: email, phone: phone })
  }

  // Some form plugins replace the form on success, so the contact typed at submit is kept.
  let lastSubmittedContact = {}

  function lead(category, form, formId) {
    let contact = form && form.querySelector ? readContact(form) : {}
    if (!contact.email && !contact.phone) {
      contact = lastSubmittedContact
    }
    const label = form && form.getAttribute && form.getAttribute('aria-label')
    core.track('Lead', { name: String(label || formId || ''), category: category })
    core.identify(contact)
  }

  // Not deferred to idle: a submit may leave the page first. Body classes never exclude a form.
  function onSubmit(event) {
    const form = event.target
    if (!form.matches || form.querySelector('input[type=password]')) {
      return
    }
    lastSubmittedContact = readContact(form)
    const excludedBy = form.closest(NOT_NEWSLETTER_FORMS)
    if (excludedBy && excludedBy !== document.body) {
      return
    }
    if (form.querySelector(NOT_SHOPPER_FIELDS) || !core.isEmail(lastSubmittedContact.email)) {
      return
    }
    subscribe(form.id || 'form', lastSubmittedContact.email, lastSubmittedContact.phone)
  }

  function onKlaviyoForm(event) {
    const detail = event.detail || {}
    const fields = detail.metaData || {}
    if (detail.type === 'stepSubmit') {
      subscribe('klaviyo', fields.$email, fields.$phone_number)
    }
  }

  // Wisepops loads late: look for it once a second, up to 10 times.
  function watchWisepops(attempt) {
    if (typeof window.wisepops !== 'function') {
      if (attempt < WISEPOPS_TRIES) {
        setTimeout(function () {
          watchWisepops(attempt + 1)
        }, 1000)
      }
      return
    }
    window.wisepops('listen', 'after-form-submit', core.safe(function (event) {
      const fields = event.target.elements || {}
      const value = function (name) {
        return fields[name] ? fields[name].value : ''
      }
      subscribe('wisepops', value('email'), value('phone-dialcode') + value('phone-number'))
    }))
  }

  function watchContactForms(jQuery) {
    jQuery(document).on('wpformsAjaxSubmitSuccess', core.safe(function (event) {
      lead('wpforms', event.target, event.target.getAttribute('data-formid'))
    }))
    jQuery(document).on('gform_confirmation_loaded', core.safe(function (_event, formId) {
      lead('gravity-forms', document.getElementById('gform_' + formId), formId)
    }))
    jQuery(document).on('fluentform_submission_success', core.safe(function (event) {
      lead('fluent-forms', event.target, event.target.getAttribute('data-form_id'))
    }))
  }

  core.onReady(function () {
    core.listen(document, 'submit', onSubmit)
    core.listen(document, 'wpcf7mailsent', function (event) {
      lead('contact-form-7', event.target, event.detail && event.detail.contactFormId)
    })
    core.listen(window, 'klaviyoForms', onKlaviyoForm)
    if (window.jQuery) {
      watchContactForms(window.jQuery)
    }
    core.whenIdle(function () {
      watchWisepops(0)
    })
  })
})()
