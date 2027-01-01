/**
 * Lowercase and trim. For Gmail, also drop dots and any +tag in the name part, since Gmail
 * treats justin.smith@gmail.com, justinsmith@gmail.com and justinsmith+shop@gmail.com as one inbox.
 */
export function normalizeEmail(email: string): string {
  const e = email.trim().toLowerCase()
  const at = e.lastIndexOf("@")
  if (at < 1) return e
  let local = e.slice(0, at)
  let domain = e.slice(at + 1)
  if (domain === "gmail.com" || domain === "googlemail.com") {
    local = local.split("+")[0].replace(/\./g, "")
    domain = "gmail.com"
  }
  return `${local}@${domain}`
}

/** Split "Name <address>" into its parts. A bare address is returned as it is. */
export function parseFrom(from: string): string | { name: string; email: string } {
  const m = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(from)
  return m && m[1] ? { name: m[1].replace(/^"|"$/g, ""), email: m[2].trim() } : (m?.[2] ?? from).trim()
}
