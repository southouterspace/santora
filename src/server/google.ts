import { env } from "cloudflare:workers"
import { flags } from "./flags"

const e = env as { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string }

/** Google sign-in is on when its flag is on and the OAuth client is configured. */
export function googleEnabled() {
  return flags.google && !!e.GOOGLE_CLIENT_ID && !!e.GOOGLE_CLIENT_SECRET
}
