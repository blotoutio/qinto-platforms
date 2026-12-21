# Blotout for WordPress

The wordpress.org plugin `blotout`. It sends WordPress and WooCommerce events to Qinto through the store's first-party domain. The merchant pastes that domain and nothing else: no account, no key.

`readme.txt` is the wordpress.org listing. This file is for developers.

## Layout

| Path | What it does |
|---|---|
| `blotout.php` | Plugin header, boots `src/Plugin.php` |
| `src/Storefront/Snippet.php` | Prints Qinto's loader byte for byte (`tests/fixtures/qinto-snippet.html`) |
| `src/Storefront/Page.php` | What a page carries: its own events, and this visitor's events, identity and order on no-cache pages only |
| `src/Storefront/Scripts.php` | Loads each storefront script only where it is needed and prints the data it reads |
| `src/Cart.php` | One cart diff per request becomes AddToCart / RemoveFromCart |
| `src/Queue.php` | Events waiting for the browser, kept in a transient per Woo session (never starts one, never writes Woo's session) |
| `src/Rest/Sync.php` | `POST /wp-json/blotout/v1/sync`: same-origin only, sets `truid`, hands out the queue |
| `src/Identity.php` | Sign-in and sign-up: identify plus alias, on the next page |
| `src/Payloads.php` | Woo products, carts and searches as Qinto standard-event properties |
| `src/OrderPayloads.php` | A Woo order as Purchase properties and the buyer's identity |
| `src/Request.php` | Reads the request headers (host, AJAX, prefetch) in one place |
| `assets/js/blotout-core.js` | Every page. Shared helpers, `track` / `identify`, the `/sync` call and the consent wait. Data: `blotoutSettings` |
| `assets/js/blotout-page.js` | Every page. PageView, ViewContent, Search, InitiateCheckout, queued events and Purchase. Data: `blotoutPage` |
| `assets/js/blotout-forms.js` | Every page. Subscribe (newsletter, Klaviyo, Wisepops) and Lead (contact forms) |
| `assets/js/blotout-cart.js` | With WooCommerce. Cart changes from the classic cart, the block cart and other buttons |
| `assets/js/blotout-checkout.js` | Checkout with items only. AddShippingInfo, AddPaymentInfo and checkout details. Data: `blotoutCheckout` |
| `assets/js/blotout-admin.js`, `assets/css/blotout-admin.css` | The Blotout settings page only |

The storefront scripts are plain JavaScript with no build step: edit them directly. Each one is deferred and loads after `blotout-core.js`, which hands out the shared helpers as `window.blotoutCore`. A size test keeps each under 3 KB gzipped and a store page under 7.5 KB.

## Delivery

Events reach the browser on four paths, each deduped by event id in `sessionStorage`:

1. Inline `visitor` data on a page marked no-cache (cart changed, checkout, order received).
2. Woo `wc-ajax` fragments for jQuery add and remove.
3. The Store API `extensions.blotout` for Blocks, followed by `/sync` to clear the queue.
4. `/sync` when the `woocommerce_cart_hash` cookie moved or `truid` is missing.

With "Wait for marketing consent" on and a WP Consent API plugin active, the loader is wrapped in `window.blotoutLoadQinto` and `blotout-core.js` runs it, and starts the other scripts, only after `wp_has_consent('marketing')`. `blotout-core.js` then loads after the API's `wp-consent-api` script, and waits while `wp_has_consent` is missing.

## Checks

PHP runs in Docker, so nothing needs installing locally:

```sh
docker run --rm -v "$PWD":/app -w /app php:8.2-cli vendor/bin/phpunit
docker run --rm -v "$PWD":/app -w /app php:7.4-cli vendor/bin/phpunit
docker run --rm -v "$PWD":/app -w /app php:8.2-cli vendor/bin/phpcs
npm ci && npm test
```

Run `composer install` the same way first. The zip for wordpress.org leaves out everything in `.distignore`.
