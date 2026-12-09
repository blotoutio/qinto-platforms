/**
 * Blotout settings page: the Check connection button and the Tracking switch.
 * Data: window.blotoutAdmin (ajaxUrl, nonce, i18n).
 */
(function () {
  'use strict'

  const settings = window.blotoutAdmin
  const domainInput = document.getElementById('blotout-domain')
  if (!settings || !domainInput) {
    return
  }

  const checkButton = document.getElementById('blotout-check-button')
  const checkResult = document.getElementById('blotout-check')
  const statusBadge = document.getElementById('blotout-badge')
  const trackingSwitch = document.getElementById('blotout-enabled')
  const trackingLabel = document.getElementById('blotout-enabled-label')
  const turnOffDialog = document.getElementById('blotout-off')

  function showCheckResult(reachable, message) {
    checkResult.className = 'blotout-check ' + (reachable ? 'is-ok' : 'is-bad')
    checkResult.textContent = (reachable ? '✓ ' : '✕ ') + message
  }

  function showUnreachableBadge() {
    statusBadge.className = 'blotout-badge blotout-badge--err'
    statusBadge.textContent = settings.i18n.unreachable
  }

  // Asks the server to request q.js from the domain in the field.
  function checkConnection() {
    const body = new FormData()
    body.append('action', 'blotout_check')
    body.append('_ajax_nonce', settings.nonce)
    body.append('domain', domainInput.value)

    checkResult.className = 'blotout-check'
    checkResult.textContent = settings.i18n.checking

    fetch(settings.ajaxUrl, { method: 'POST', credentials: 'same-origin', body: body })
      .then(function (response) {
        return response.json()
      })
      .then(function (reply) {
        const answered = Boolean(reply && reply.success)
        const result = answered && reply.data ? reply.data : {}
        const reachable = Boolean(result.ok)
        showCheckResult(reachable, result.message || settings.i18n.failed)
        if (answered && !reachable) {
          showUnreachableBadge()
        }
      })
      .catch(function () {
        showCheckResult(false, settings.i18n.failed)
      })
  }

  function updateTrackingLabel() {
    trackingLabel.textContent = trackingSwitch.checked ? settings.i18n.on : settings.i18n.off
  }

  function keepTrackingOn() {
    trackingSwitch.checked = true
    updateTrackingLabel()
  }

  checkButton.addEventListener('click', checkConnection)
  // A saved domain is checked on open, so one that stopped answering shows without a click.
  if (statusBadge.classList.contains('blotout-badge--ok')) {
    checkConnection()
  }

  // Turning Tracking off asks first; Cancel (or Escape) keeps it on.
  trackingSwitch.addEventListener('change', function () {
    updateTrackingLabel()
    if (!trackingSwitch.checked && turnOffDialog && turnOffDialog.showModal) {
      turnOffDialog.showModal()
    }
  })
  if (turnOffDialog) {
    turnOffDialog.addEventListener('click', function (event) {
      const choice = event.target && event.target.value
      if (choice === 'cancel') {
        keepTrackingOn()
      }
      if (choice === 'cancel' || choice === 'off') {
        updateTrackingLabel()
        turnOffDialog.close()
      }
    })
    turnOffDialog.addEventListener('cancel', keepTrackingOn)
  }
})()
