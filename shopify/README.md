# Blotout for Shopify

A Shopify public app that connects a merchant's store to the [Blotout](https://blotout.io) platform and
turns on first-party event tracking on their storefront.

- **`AGENTS.md`**: the invariants. Read it before changing anything.

## The shape of it

```
Shopify Admin (embedded, App Bridge)
   └─ app/routes/app* ──session token──▶ React Router on a Cloudflare Worker ──▶ D1 (Drizzle)
                                             ├──▶ Shopify Admin API (pixel, app metafield, themes)
                                             └──▶ Blotout platform API (teams, sites, DNS, settings)

Storefront
   ├─ extensions/blotout-pixel  (web pixel, loads Qinto's q.js)
   └─ extensions/blotout-embed  (theme app embed)
```

React Router 7 with `@shopify/shopify-app-react-router`, run on Workers by `@cloudflare/vite-plugin`.

## Getting set up

```bash
pnpm install
cp .dev.vars.example .dev.vars     # then fill it in; see the comments in the file
pnpm dev                           # `shopify app dev`: links your own dev app, tunnel, local D1
```

The first `pnpm dev` asks which app to use: create or pick **your own dev app**, never *[Sandbox]
Blotout* or *Blotout*. Its config lands in `shopify.app.toml`, which is gitignored.

`shopify.web.toml` applies local D1 migrations, then runs `react-router dev`. The Worker never sees
`process.env`, so `vite.config.ts` copies the CLI's `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`,
`SHOPIFY_APP_URL` (tunnel) and `SCOPES` into the Worker's vars. A key in `.dev.vars` beats those.

## Testing the pixel as a custom pixel

```bash
cd extensions/blotout-pixel
QINTO_HOST=<qinto host> QINTO_ROOT_DOMAIN=<store domain> pnpm build:custom-pixel
```

Paste `extensions/blotout-pixel/custom-pixel/custom-pixel.js` into the store's **Settings → Customer events → Add custom pixel**, with
Permission *Not required* and Data sale *Data collected does not qualify as data sale*.

## App configs

| File | Shopify app | Committed |
|---|---|---|
| `shopify.app.toml` | your dev app | no |
| `shopify.app.sandbox.toml` | *[Sandbox] Blotout* | yes |
| `shopify.app.production.toml` | *Blotout* | yes |

Scopes, webhooks and URLs live in the toml and go live with `shopify app deploy`. Scopes are also
in `SCOPES` in `wrangler.jsonc`, three times; change all four places together.

`[network_access] allowed_sources` lists the Qinto URL hosts the embed and pixel talk to:
`*.dev.qinto.tech` for sandbox and your dev app, `*.dev.qinto.io` for production, each as `https://` and
`wss://`. A merchant's own first-party domain is different on every store and can't be listed.

## Releasing

**Actions → Release → Run workflow**, the same form as SHOPLINE's. Release to `sandbox`, test on the
dev store, then run the same release name against `production`.

| Input | What it does |
|---|---|
| **App** = `shopify` | Lint, typecheck, `db:check`, tests with coverage, build, apply D1 migrations, deploy the Worker, tag `shopify-<release>-<type>` |
| **Shopify App** = `shopify` | `shopify app deploy --config <type> --allow-updates`: app config, pixel and embed, as one new app version, released straight away |
| **Type** | `sandbox` or `production` |
| **Release name** | Run title, tag, and the app version's message |

Leave a dropdown on *Select* to skip it. With both picked, the app version goes out after the Worker.
Production releases run only from `main`. Restrict the `*-production` GitHub environments to
`main` with required reviewers too (Settings → Environments); that one is a repo setting, not code.
Unlike SHOPLINE there is no manual "create version" step.

| | Sandbox | Production |
|---|---|---|
| Shopify app | *[Sandbox] Blotout* | *Blotout* |
| Worker | `blotout-shopify-sandbox`, `shopify-sandbox.qinto.tech` | `blotout-shopify`, `shopify.blotout.io` |
| D1 | `blotout-shopify-sandbox` | `blotout-shopify` |
| Qinto | `api.qinto.tech`, `portal.qinto.tech` | `qinto-api.blotout.io`, `platform.blotout.io` |
| Wrangler | `env.sandbox` in `wrangler.jsonc` | `env.production` in `wrangler.jsonc` |
| GitHub environment | `shopify-sandbox` | `shopify-production` |

### How a target is picked

One `wrangler.jsonc`: the top level is local dev and tests, `env.sandbox` and `env.production` are
the targets. `CLOUDFLARE_ENV=<type> pnpm build` bakes that env into `build/server/wrangler.json`, and a
plain `wrangler deploy` deploys it. Never pass `--env` to `wrangler deploy`. `vars` and
`d1_databases` are not inherited, so each block repeats them.

### What a release reads

Each GitHub environment holds three secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and
`SHOPIFY_SERVICE_ACCOUNT_TOKEN`. Everything else is committed: `client_id` from
`shopify.app.<type>.toml`, the D1 id and `SHOPIFY_API_KEY` from `env.<type>` in `wrangler.jsonc`.

The Worker's secrets (`SHOPIFY_API_SECRET`, `QINTO_CLIENT_ID`, `QINTO_CLIENT_SECRET`, `TOKEN_KEK`)
are set once on the Worker, never by a release.

### Setting up a target, once

1. Create the app in the Dev Dashboard. Put its Client ID in `client_id` in
   `shopify.app.<type>.toml` and in `SHOPIFY_API_KEY` under `env.<type>` in `wrangler.jsonc`.
2. `wrangler d1 create <database_name>`, and put the id in `env.<type>.d1_databases`.
3. `wrangler secret put <NAME> --env <type>` for each of the four Worker secrets. `TOKEN_KEK` must
   never change afterwards: no stored token decrypts under a different one.
4. Create a service account with **App development** permission on that app (Dev Dashboard → the
   app → Settings) and copy its token.
5. Create the `shopify-<type>` GitHub environment with the three secrets.
6. Release the Worker first, then the Shopify App, so the app's URLs answer when it goes live.

Commit the files from steps 1 and 2. A release refuses to run while any of those values is empty, or
while `client_id` and `SHOPIFY_API_KEY` disagree.

### From a laptop

```bash
pnpm db:migrate:sandbox            # or db:migrate:production
pnpm deploy:sandbox                # or deploy:production
pnpm shopify app deploy --config sandbox
```

Roll the Worker back with `wrangler rollback --env <type>`, the app version from the Dev Dashboard's
**Versions** page. D1 migrations are not rolled back.

## Before you call anything done

```bash
pnpm full-check
```

`format` → `typecheck` → `db:check` → `test:coverage` → `test:ui` → pixel tests, stopping at the first failure.

## Scopes

`read_customer_events`, `read_pixels`, `write_pixels`, `read_themes` for tracking; `read_orders`,
`read_all_orders`, `read_customers`, `write_customers`, `read_products`, `read_inventory` for the
order sync. Don't submit for review until the order sync uses them: `read_all_orders` needs its own
approval and the protected customer data form.
