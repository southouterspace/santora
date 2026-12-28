import { flags } from "./flags"
import { vars } from "./vars"

/** Google sign-in is on when its flag is on and the OAuth client is configured. */
export function googleEnabled() {
  return flags.google && !!vars.GOOGLE_CLIENT_ID && !!vars.GOOGLE_CLIENT_SECRET
}
