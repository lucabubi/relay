/* Consent gate for Relay. No non-essential tag is requested before a choice is saved.
   The preference itself is kept in localStorage: it is necessary to remember the choice. */
(function () {
  'use strict'

  var KEY = 'relay.consent.v1'
  var VERSION = 1
  var GTM_ID = 'GTM-T6KKSX63'
  var GTM_SRC = 'https://www.googletagmanager.com/gtm.js?id=' + GTM_ID

  var DEFAULTS = {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    functionality_storage: 'denied',
    personalization_storage: 'denied',
    security_storage: 'granted'
  }

  var state = null
  var root, banner, status, reopen, options, toggle, analytics, marketing

  function blank() {
    return { version: VERSION, analytics: false, marketing: false, savedAt: null }
  }

  function normalize(value) {
    var out = blank()
    if (!value || value.version !== VERSION) return out
    out.analytics = value.analytics === true
    out.marketing = value.marketing === true
    out.savedAt = typeof value.savedAt === 'string' ? value.savedAt : null
    return out
  }

  function read() {
    try {
      var raw = window.localStorage.getItem(KEY)
      return raw ? normalize(JSON.parse(raw)) : null
    } catch (error) {
      return null
    }
  }

  function write(value) {
    var record = {
      version: VERSION,
      analytics: value.analytics,
      marketing: value.marketing,
      savedAt: new Date().toISOString()
    }
    try {
      window.localStorage.setItem(KEY, JSON.stringify(record))
    } catch (error) {
      /* Private browsing can block storage; the choice still applies to this page view. */
    }
    return record
  }

  function ensureDataLayer() {
    window.dataLayer = window.dataLayer || []
    if (typeof window.gtag !== 'function') {
      window.gtag = function () { window.dataLayer.push(arguments) }
    }
  }

  function signals(value) {
    var analyticsState = value.analytics ? 'granted' : 'denied'
    var marketingState = value.marketing ? 'granted' : 'denied'
    return {
      analytics_storage: analyticsState,
      ad_storage: marketingState,
      ad_user_data: marketingState,
      ad_personalization: marketingState,
      personalization_storage: marketingState,
      functionality_storage: 'denied',
      security_storage: 'granted'
    }
  }

  function gtmScript() {
    return document.querySelector('script[data-relay-gtm]')
  }

  function injectGtm() {
    if (gtmScript()) return
    var script = document.createElement('script')
    script.async = true
    script.src = GTM_SRC
    script.setAttribute('data-relay-gtm', '')
    document.head.appendChild(script)
  }

  function apply(value, reloadOnRemoval) {
    state = normalize(value)
    ensureDataLayer()
    window.gtag('consent', 'update', signals(state))

    var wantsTags = state.analytics || state.marketing
    var loaded = !!gtmScript()

    if (wantsTags) {
      injectGtm()
    } else if (loaded && reloadOnRemoval) {
      /* The container cannot be unloaded in place. A reload stops further tag requests. */
      window.location.reload()
    }
  }

  function announce(message) {
    if (status) status.textContent = message
  }

  function syncControls() {
    if (!analytics || !marketing) return
    analytics.checked = !!(state && state.analytics)
    marketing.checked = !!(state && state.marketing)
  }

  function openBanner(moveFocus) {
    if (!banner) return
    banner.hidden = false
    if (reopen) reopen.hidden = true
    if (options) options.hidden = true
    if (toggle) toggle.setAttribute('aria-expanded', 'false')
    syncControls()
    announce('Cookie preferences opened')
    if (moveFocus) {
      window.requestAnimationFrame(function () {
        var first = banner.querySelector('button')
        if (first) first.focus()
      })
    }
  }

  function closeBanner() {
    if (banner) banner.hidden = true
    if (reopen) reopen.hidden = false
  }

  function commit(next) {
    var loaded = !!gtmScript()
    var wantsTags = next.analytics || next.marketing
    var record = write(next)

    state = normalize(record)
    syncControls()

    if (!wantsTags && loaded) {
      window.gtag('consent', 'update', signals(state))
      window.location.reload()
      return
    }

    apply(record, false)
    closeBanner()
    announce(wantsTags
      ? 'Cookie preferences saved. Optional tags are enabled.'
      : 'Cookie preferences saved. Optional tags are disabled.')
  }

  function build() {
    root = document.createElement('div')
    root.className = 'cc-root'
    root.setAttribute('data-consent-root', '')
    root.innerHTML = '' +
      '<section class="cc-banner" data-consent-banner role="region" aria-labelledby="cc-title" aria-describedby="cc-copy" hidden>' +
        '<p class="cc-eyebrow">Relay privacy</p>' +
        '<h2 class="cc-title" id="cc-title">Your cookie choices</h2>' +
        '<p class="cc-copy" id="cc-copy">Strictly necessary storage keeps you signed in and runs the app. With your permission, Relay also loads Google Tag Manager, whose tags may set cookies and process technical data such as your IP address, user agent and page URL. Choose what to allow; you can change it later from the Cookie button.</p>' +
        '<div class="cc-actions">' +
          '<button class="cc-btn cc-btn--accept" type="button" data-consent="accept">Accept all</button>' +
          '<button class="cc-btn cc-btn--reject" type="button" data-consent="reject">Reject non-essential</button>' +
        '</div>' +
        '<button class="cc-btn--quiet" type="button" data-consent="customize" aria-expanded="false" aria-controls="cc-options">Customize categories</button>' +
        '<div class="cc-options" id="cc-options" hidden>' +
          '<fieldset>' +
            '<legend>Optional categories</legend>' +
            '<p class="cc-note">These are off by default. Turn on only what you want to allow.</p>' +
            '<label class="cc-option" for="cc-analytics">' +
              '<input type="checkbox" id="cc-analytics">' +
              '<span><strong>Analytics &amp; measurement</strong><span>Loads Google Tag Manager to understand how the site is used. Tags may process IP address, user agent and page URL and may set cookies.</span></span>' +
            '</label>' +
            '<label class="cc-option" for="cc-marketing">' +
              '<input type="checkbox" id="cc-marketing">' +
              '<span><strong>Marketing &amp; personalisation</strong><span>Allows container tags to use advertising or personalisation storage. Relay’s own app code sets no advertising cookies.</span></span>' +
            '</label>' +
          '</fieldset>' +
          '<p class="cc-note">Strictly necessary storage is always active. See the Cookie Policy for the full list and durations.</p>' +
          '<button class="cc-btn cc-btn--accept" type="button" data-consent="save">Save choices</button>' +
        '</div>' +
        '<div class="cc-links"><a href="/privacy.html">Privacy Policy</a><a href="/cookies.html">Cookie Policy</a></div>' +
      '</section>' +
      '<button class="cc-reopen" type="button" data-consent-open hidden>Cookie</button>' +
      '<div class="cc-status" aria-live="polite" aria-atomic="true" data-consent-status></div>'

    document.body.appendChild(root)

    banner = root.querySelector('[data-consent-banner]')
    status = root.querySelector('[data-consent-status]')
    reopen = root.querySelector('[data-consent-open]')
    options = root.querySelector('#cc-options')
    toggle = root.querySelector('[data-consent="customize"]')
    analytics = root.querySelector('#cc-analytics')
    marketing = root.querySelector('#cc-marketing')

    root.addEventListener('click', function (event) {
      var target = event.target.closest('[data-consent], [data-consent-open]')
      if (!target) return

      if (target.hasAttribute('data-consent-open')) {
        openBanner(true)
        return
      }

      var action = target.getAttribute('data-consent')

      if (action === 'accept') {
        commit({ analytics: true, marketing: true })
      } else if (action === 'reject') {
        commit({ analytics: false, marketing: false })
      } else if (action === 'customize') {
        var opening = options.hidden
        options.hidden = !opening
        toggle.setAttribute('aria-expanded', String(opening))
        if (opening) syncControls()
      } else if (action === 'save') {
        commit({ analytics: analytics.checked, marketing: marketing.checked })
      }
    })

    document.querySelectorAll('[data-consent-open]').forEach(function (button) {
      if (button === reopen) return
      button.addEventListener('click', function () { openBanner(true) })
    })

    window.RelayConsent = {
      open: function () { openBanner(true) },
      get: function () { return normalize(state) }
    }
  }

  function init() {
    /* These defaults are pushed before the container exists, so no tag can see a granted signal. */
    ensureDataLayer()
    window.gtag('consent', 'default', DEFAULTS)
    window.gtag('js', new Date())

    state = read()
    build()
    syncControls()

    if (state) {
      apply(state, false)
      closeBanner()
    } else {
      openBanner(false)
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true })
  } else {
    init()
  }
})()