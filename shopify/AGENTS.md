# Blotout for Shopify

A Shopify public app that connects a merchant's store to the Blotout platform and turns on
first-party event tracking on their storefront. React Router on Cloudflare Workers, D1 via Drizzle,
a web pixel and a theme app embed under `extensions/`.

## "Session" means three unrelated things here

Keep them apart:

- **The Shopify session token**: a short-lived JWT App Bridge hands the embedded app on every request.
  It proves *who is looking at the app right now*.
- **The `session` row**: the store's offline Admin API access token, stored by
  `@shopify/shopify-app-session-storage-drizzle` with both tokens encrypted under `TOKEN_KEK`
  (`shopify/session-storage.ts`). It proves *the store installed us*. It expires and the library
  refreshes it.
- **The Blotout grant**: `qinto_connections`, the merchant's `qoa_`/`qor_` pair. It proves *a Blotout
  user authorized us for their teams*.

A function that takes "the session" must say which one.

## A token never crosses into the browser

Any runtime, any reason, including redacted and including dev. No loader or action returns one, no
log prints one, no response body carries one.

## Never deploy a Qinto site

Deploying is Qinto's. The app may create a site, run DNS and change its settings and origins, but
never calls `/deploy`. A site still `pending` was never deployed: the app deep-links the merchant to
`/team/{teamId}/domain/{domainId}/settings/general` in Qinto, whose Deployment card deploys it.

## Never mention billing

No price, plan, charge or trial anywhere in the app, its copy or its errors. The listing says "Free
to install, needs a Blotout account"; Blotout bills, not this app.

## Scopes are a decision

The list in `shopify.app.<type>.toml` and `SCOPES` in `wrangler.jsonc` is decided, not tuned. Never
add, drop or reorder one without that decision; every extra scope is a review question and a bigger
blast radius on a stolen token. Change all five places together: both app tomls and the three
`SCOPES` in `wrangler.jsonc` (`test/config/scopes.test.ts` checks they match).

## Never point a committed app config at a tunnel

`shopify app dev` runs against your own gitignored `shopify.app.toml`. The sandbox and production
configs ship only through the Release workflow.

## Before finishing, run `pnpm full-check`

`format` → `typecheck` → `db:check` → `test:coverage` → `test:ui` → pixel tests, stopping at the
first failure. It is part of "done", not a separate chore.

## Don't create git branches unless asked

## Comment policy

Delete a comment unless removing it would let a maintainer introduce a bug because of a non-local
constraint the code cannot express. No comment restates the line below it, and no comment narrates
history ("previously we…").
