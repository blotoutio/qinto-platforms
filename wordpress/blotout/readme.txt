=== Blotout ===
Contributors: blotout
Tags: analytics, woocommerce, conversion tracking, tracking, server-side tracking
Requires at least: 6.3
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Sends your WordPress and WooCommerce events to Blotout from your own first-party domain.

== Description ==

Blotout sends your store's events to the Blotout Platform (Qinto) from your own first-party domain, for example `data.yourstore.com`. Qinto then forwards them to the ad and analytics apps you install there.

You need a Blotout Platform (Qinto) site with its first-party domain set up. You paste one thing here: that domain. There is no account to connect and no key to store.

Events sent, using Qinto's standard event names:

* PageView on every page.
* Search on search results pages.
* Subscribe when a newsletter form or a Klaviyo or Wisepops popup is submitted.
* Lead when a contact form is sent (Contact Form 7, WPForms, Gravity Forms, Fluent Forms).
* With WooCommerce: ViewContent, AddToCart, RemoveFromCart, InitiateCheckout, AddShippingInfo, AddPaymentInfo and Purchase (once per order).

Consent: when a consent plugin that uses the WP Consent API is active (for example Complianz, CookieYes or Blotout Consent), Blotout loads and sends nothing until the visitor allows marketing. This is on by default; you can turn it off on the Blotout page if consent is handled elsewhere, such as the consent app on your Blotout Platform site.

The plugin is built to keep your store fast: small deferred scripts, each loaded only where it is needed (under 7.5 KB gzipped in all on a store page), no database writes on page views, and pages stay cacheable. Your site gets one small extra request on a visitor's first page and after a cart change, never on repeat views of an unchanged cart.

== Installation ==

1. Install and activate Blotout from Plugins > Add New.
2. In the Blotout Platform, open your site and copy its first-party domain.
3. Open Blotout in the WordPress admin menu, paste the domain and click Save Changes.
4. Click Check connection to confirm the domain answers.
5. In the Blotout Platform, open your site's Settings > Capturing data and enter `truid` under "Recover visitors with your own cookie". This lets Blotout recognise returning visitors by the plugin's cookie. Leave "Page load" off on that page: the plugin sends PageView itself, so turning it on counts each page twice.

== Frequently Asked Questions ==

= Do I need WooCommerce? =

No. Without WooCommerce the plugin sends PageView, Search, Subscribe and Lead, and links signed-in users. The store events switch on when WooCommerce is active.

= Does it work with page caching? =

Yes. Pages are the same for every visitor. Events that belong to one shopper are sent only on pages that are never cached (cart changes, checkout, order received), or fetched by a small request.

= Does it respect cookie consent? =

Yes, through the WP Consent API. With a compatible consent plugin active, nothing loads, no cookie is set and no event is sent until the visitor allows marketing. Turn off "Wait for marketing consent" on the Blotout page only if consent is handled elsewhere.

= How do I stop tracking without losing my settings? =

Turn Tracking off on the Blotout page. Your domain is kept.

== External services ==

This plugin connects your site to the Blotout Platform (Qinto), run by Blotout, at the first-party domain you enter (for example `data.yourstore.com`). Nothing is sent until you save a domain with Tracking on.

What is sent, and when:

* On every page load (after consent, when a consent plugin is active): your visitors' browsers load `https://<your domain>/q.js` and the plugin sends a PageView with the page path and title. The request carries what any script request carries: IP address, user agent, referrer and the page URL. `q.js` may in turn load the scripts of the apps you install on your site in the Blotout Platform; which apps those are is your choice there, not this plugin's.
* When a visitor views a product, searches (the search term), changes their cart, starts checkout, picks shipping or payment, or places an order: the event name, the products (id, variation id, SKU, name, category, brand, image, URL, quantity, price), cart or order totals, order id, currency, tax, shipping and the coupons used.
* When a visitor signs in or registers, and while they fill in the checkout fields: the details they entered (email, phone, first and last name, city, state, country, postal code) and, for signed-in users, their WordPress user id.
* When a visitor submits a form with an email field (newsletter, contact form, popup), other than the checkout, sign-in, search, comment, password and send-to-a-friend forms: the email and, if present, the phone they entered.

Cookies: the plugin sets one cookie, `truid`, a random visitor id kept for 400 days, so the same visitor is recognised across visits. It is set by your own site (`/wp-json/blotout/v1/sync`), not by Blotout. The plugin's script also reads WooCommerce's own `woocommerce_cart_hash` cookie to notice cart changes, and keeps small markers in the browser's session storage (`blotout_seen`, `blotout_h`, `blotout_id`, `blotout_t`) and local storage (`blotout_orders`) so no event is sent twice. Blotout's `q.js` sets its own cookies on your domain: `q_user_id` (visitor id, 400 days), `q_session` (30 minutes) and `q_user_sig` (signature of the visitor id).

Admin check: when you open the Blotout page with a domain saved, or click Check connection, your server requests `https://<your domain>/q.js` once to confirm it answers. Nothing about your site or users is sent.

Terms of service: https://blotout.io/terms-of-service
Privacy policy: https://blotout.io/privacy-policy

== Privacy ==

The plugin adds suggested text to Settings > Privacy > Policy Guide that you can copy into your privacy policy. It also registers a personal data eraser (Tools > Erase Personal Data) that removes any visitor details still waiting to be sent. Data already sent is held by the Blotout Platform; see its privacy policy above.

== Changelog ==

= 1.0.0 =
* First release.
