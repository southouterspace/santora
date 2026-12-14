# Notes for coding agents

- Workflow: no pull requests. Commit straight to `main` and put new or unfinished features behind a flag in `src/lib/flags.ts` (trunk-based development).
- UI components come from ui-sdk (`@ui-sdk/react/<component>`). Read the bundled docs in `node_modules/@ui-sdk/react/docs/` (start with `llms.txt` and `components/<name>.md`) before using a component. `web.css` already draws icons for steppers, clear buttons and toast close, so don't add text glyphs inside them. Shared wrappers live in `src/components/ui.tsx`.
- Server code reads bindings with `import { env } from "cloudflare:workers"`. Server functions use `createServerFn().validator(zod).handler()`.
- Auth is Better Auth (`src/server/better-auth.ts`, client in `src/lib/auth-client.ts`). Passwords use PBKDF2 (`src/server/crypto.ts`) because scrypt is too slow on Workers.
- After changing `src/server/schema.ts`, run `npm run db:generate` and commit the new file in `drizzle/`. After changing `wrangler.jsonc`, run `npm run cf-typegen`.
- Checks: `npm run typecheck`, `npm test`, and `scripts/smoke.mjs` for a phone-size end-to-end run.
