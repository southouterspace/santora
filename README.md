# Santora Health ordering site

Invite-only product list and ordering site for Santora Health, with an admin back office.

- **Customers:** sign in (passkey, password, or emailed sign-in link), see their own prices, search the list, set quantities, apply a discount code, place an order, and pay by Venmo or Zelle. They get an order number by email and can see order history and tracking.
- **Admin:** profit dashboard by day, month or year; products and list/cost prices (with bulk % changes); customers, invites, tiers and per-customer prices; orders (mark paid, add tracking, refunds, shipping cost); discount codes; store settings.

## Stack

TanStack Start (React 19) on Cloudflare Workers, Cloudflare D1 through Drizzle, Better Auth (passkeys, password, magic link, admin), ui-sdk (`@ui-sdk/react`) components styled with Tailwind v4.

## Run it locally

```sh
npm install
cp .dev.vars.example .dev.vars            # local secrets and flags (all features on)
npm run db:migrate:local                  # create tables in the local D1
npm run db:seed:local                     # load products (see "Catalog data" below)
npm run dev                               # http://localhost:3000
```

Open http://localhost:3000/setup to create the owner (admin) account. After that, invite customers from **Admin → Customers**. Emails print to the terminal until an email provider is set up, so you can copy invite links from there or from the invite screen.

Checks:

```sh
npm run typecheck
npm test                                  # pricing, discounts, profit, tracking, flags
NODE_PATH=$(npm root -g) node scripts/smoke.mjs   # phone-size end-to-end run against a fresh local DB
```

## Deploy to Cloudflare

Production runs at https://santorahealth.com. The `www` address and the old `santora.southouterspace.workers.dev` address redirect there. Cloudflare Workers Builds watches `main`: every push runs `npm ci && npm run build`, applies new D1 migrations, and deploys. The steps below are only for setting it up from scratch.

```sh
npx wrangler d1 create santora-db         # paste the printed database_id into wrangler.jsonc
npm run db:migrate:remote
npm run db:seed:remote
npx wrangler secret put BETTER_AUTH_SECRET   # 32+ random characters: openssl rand -base64 32
npx wrangler secret put ADMIN_EMAILS         # comma-separated; only these emails can ever be admins
npm run deploy
```

Then set `APP_URL` in `wrangler.jsonc` (or the dashboard) to the live URL, redeploy, and visit `/setup` once to create the owner account.

Optional:

- **Email:** production sends through Cloudflare Email Sending (`EMAIL_PROVIDER` = `cloudflare`, the `EMAIL` binding). `EMAIL_FROM` must be on a domain onboarded under Compute > Email Service. To use Resend instead, set `EMAIL_PROVIDER` to `resend` and `wrangler secret put RESEND_API_KEY`.
- **Live tracking:** turn on the `liveTracking` flag, `wrangler secret put EASYPOST_API_KEY`, then pick EasyPost in Admin → Settings. Without it, tracking numbers still become carrier links.

## Admins

Only the emails in the `ADMIN_EMAILS` secret can be admins. It's a secret, not a var, so the addresses stay out of this public repo. `/setup` only accepts one of those emails. When an admin invites a customer whose email is on the list from Admin → Customers, that account becomes an admin. Any other account with the admin role is treated as a customer.

## Google sign-in

"Continue with Google" shows on the sign-in page once `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set as Worker secrets. In Google Cloud Console, create an OAuth client (type: Web application) with:

- Authorized JavaScript origins: `https://santorahealth.com`
- Authorized redirect URIs: `https://santorahealth.com/api/auth/callback/google` (add `http://localhost:3000/api/auth/callback/google` for local dev)

A Google sign-in joins the existing or invited account with the same email. While sign-up is invite-only, Google can't create new accounts.

## Feature flags (trunk-based development)

All work ships to `main`. Unfinished or not-yet-launched features stay behind flags in `FEATURE_FLAGS`, a comma list set in `wrangler.jsonc` vars, the Cloudflare dashboard, or `.dev.vars`. A name with a leading `-` forces it off. Defaults are in `src/lib/flags.ts`.

| Flag | Default | What it does |
| --- | --- | --- |
| `storefront` | off | Opens the store to customers. While off, visitors see "Coming soon"; sign-in, setup and admin still work. |
| `passkeys` | on | Passkey sign-in and passkey management. |
| `magicLink` | off | "Email me a link" on the sign-in page. |
| `liveTracking` | off | Live carrier status and ETA through a tracking service. |
| `google` | on | "Continue with Google", once the Google OAuth secrets are set. |
| `openSignup` | on | Lets the admin switch sign-up from invite-only to approval or open. |
| `signupEmails` | on | Approval sign-up: emails the store about a new account request, and the customer once approved. |

To launch: set `FEATURE_FLAGS` to `storefront` in production.

## Decisions still open (kept configurable)

Shipping, tax, inventory tracking, tracking service, domain and branding are all settings in Admin → Settings, not hard-coded. Defaults: no shipping charge, no tax, inventory off, links-only tracking.

## Notes

- Money is stored in integer cents. Prices resolve in this order: product fixed price, product % off, customer % off, tier % off, list price.
- A discount code that doesn't stack is worked out from list prices, and the customer pays whichever total is lower. Stackable codes come off the customer's own prices.
- Profit counts orders by the date they were marked paid: net sales (after codes and refunds) plus shipping charged, minus product cost and shipping paid. Tax is excluded.
## Catalog data

This repository is public, so the real catalog (supplier costs) and the owner's payment and contact details are not committed. They live in `seed/catalog.private.mjs`, which is gitignored. With that file in place, `npm run db:seed:local` / `db:seed:remote` load all 98 products plus the Venmo/Zelle and notification settings. Without it, a small made-up sample catalog from `seed/catalog.example.mjs` is loaded, and payment details are entered in Admin → Settings.

List prices come from the "LUMINA PRICE 2026" sheet and costs from the supplier cost sheet.
