// Feature flags for trunk-based development: code ships to main, features turn on per environment.
// Set FEATURE_FLAGS in wrangler.jsonc vars (or the Cloudflare dashboard) to a comma-separated list,
// e.g. "storefront,passkeys,magicLink". A name prefixed with "-" forces it off.

export const FLAG_DEFAULTS = {
  /** Customers can see and use the store. Off = visitors see "Coming soon"; admin still works. */
  storefront: false,
  /** Sign in with a passkey (Face ID, Touch ID, Windows Hello) and register passkeys. */
  passkeys: true,
  /** "Email me a link" on the login page. Off: "Forgot password?" already covers getting in by email. */
  magicLink: false,
  /** Live carrier status/ETA through a paid tracking service (choice of service is still TBD). */
  liveTracking: false,
  /** "Continue with Google" on the sign-in page (also needs GOOGLE_CLIENT_ID/SECRET). */
  google: true,
  /** Lets the admin switch sign-up from invite-only to approval or open. */
  openSignup: true,
  /** Approval sign-up: email the store when someone requests an account, and the customer once approved. */
  signupEmails: true,
  /** Admins can draft an order for a customer and place it for them (Admin > Orders > New order). */
  draftOrders: true,
  /** Speed: keep the signed-in session in a signed cookie for 12 hours instead of reading D1 on every request.
   *  Turn off ("-sessionCache") if sign-outs or account disables must apply instantly everywhere. */
  sessionCache: true,
  /** Speed: keep store settings in Worker memory for 30 seconds instead of reading D1 on every request. */
  settingsCache: true,
  /** Pixel-shader bottle pictures on the shop cards. */
  productImages: false,
  /** Admins can connect ChatGPT (Admin > Settings) to manage customer accounts by asking. */
  chatgpt: true,
} as const

export type FlagName = keyof typeof FLAG_DEFAULTS
export type Flags = Record<FlagName, boolean>

export function parseFlags(raw: string | undefined | null): Flags {
  const flags: Flags = { ...FLAG_DEFAULTS }
  for (const part of (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const off = part.startsWith("-")
    const name = (off ? part.slice(1) : part) as FlagName
    if (name in flags) flags[name] = !off
  }
  return flags
}
