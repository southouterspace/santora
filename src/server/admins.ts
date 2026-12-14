import { env } from "cloudflare:workers"
import { normalizeEmail } from "../lib/email"

// Who may be an admin. Set ADMIN_EMAILS (a Worker secret, comma-separated) in production;
// it is kept out of git because the repository is public. When it is empty (local dev),
// any account with the admin role counts.

export function adminEmails(): string[] {
  const raw = (env as { ADMIN_EMAILS?: string }).ADMIN_EMAILS ?? ""
  return raw
    .split(",")
    .map((s) => normalizeEmail(s))
    .filter(Boolean)
}


/** True if this email is allowed to hold the admin role. */
export function mayBeAdmin(email: string | null | undefined): boolean {
  const list = adminEmails()
  if (list.length === 0) return true
  return !!email && list.includes(normalizeEmail(email))
}

/** True if this email is on the allowlist, so its account should be made an admin. */
export function isListedAdmin(email: string | null | undefined): boolean {
  const list = adminEmails()
  return list.length > 0 && !!email && list.includes(normalizeEmail(email))
}
