# Notes for coding agents

- Workflow: no pull requests. Commit straight to `main` and put new or unfinished features behind a flag in `src/lib/flags.ts` (trunk-based development).
- UI is shadcn on the ui-sdk base (Luma style, neutral theme, Inter, lucide icons; see `components.json`). Add components with `npx shadcn@latest add <name>`; they land in `src/components/ui/`. App-level wrappers (TextField, Btn, Sheet, QtyInput...) live in `src/components/ui.tsx`. Use theme tokens (`bg-primary`, `text-muted-foreground`, `bg-card`...) rather than raw gray/blue colors. ui-sdk primitive docs are in `node_modules/@ui-sdk/react/docs/`.
- Signed-out visitors to `/` are sent to `/login` unless the storefront flag is on and Settings shows products to visitors.
- Draft orders (`draftOrders` flag): admins build an order for a customer at `/admin/orders/new` at that customer's prices. Drafts have status `draft` and number `D-{id}`, are hidden from the customer, reports and discount counts, and get an `S-` number, stock reservation and emails only when placed (`src/server/orders.ts`).
- Server code reads bindings with `import { env } from "cloudflare:workers"`. Server functions use `createServerFn().validator(zod).handler()`.
- Auth is Better Auth (`src/server/better-auth.ts`, client in `src/lib/auth-client.ts`). Passwords use PBKDF2 (`src/server/crypto.ts`) because scrypt is too slow on Workers.
- After changing `src/server/schema.ts`, run `npm run db:generate` and commit the new file in `drizzle/`. After changing `wrangler.jsonc`, run `npm run cf-typegen`.
- Desktop layout starts at `lg`: the shop is a card grid with the order panel (`src/components/order-panel.tsx`) instead of the docked bar, checkout and order pages are two columns, and Admin > Products is a table. Below `lg` everything is one column. Header, shop, badges and footer share the `site-width` utility.
- Product pictures (`productImages` flag): `src/components/bottle.tsx` puts the name and strength as text over one of three shared pixel bottles (`src/assets/bottles/`, styles under `.bottle`). New products need no new files. Keep each file under 4 KB so Vite inlines it.
- The shop hydrates card by card (`ProductCard` in `src/routes/index.tsx`). Don't change a React context value above it during load: that forces every card to hydrate in one long task.
- Checks: `npm run typecheck`, `npm test`, and `scripts/smoke.mjs` for a phone-size end-to-end run.
