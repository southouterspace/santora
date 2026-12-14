import { env } from "cloudflare:workers"

export interface Email {
  to: string | string[]
  subject: string
  html: string
  text: string
  replyTo?: string
}

/**
 * Send an email through the configured provider. EMAIL_PROVIDER=log (default) only logs,
 * so the site works before an email service is chosen. Never throws: an email failure
 * must not lose an order.
 */
export async function sendEmail(msg: Email): Promise<{ ok: boolean; error?: string }> {
  if (!msg.to) return { ok: false, error: "No recipient (set the email addresses in Admin > Settings)" }
  const provider = (env as { EMAIL_PROVIDER?: string }).EMAIL_PROVIDER ?? "log"
  try {
    if (provider === "resend") {
      const key = (env as { RESEND_API_KEY?: string }).RESEND_API_KEY
      if (!key) throw new Error("RESEND_API_KEY is not set")
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: (env as { EMAIL_FROM?: string }).EMAIL_FROM,
          to: Array.isArray(msg.to) ? msg.to : [msg.to],
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
          reply_to: msg.replyTo,
        }),
      })
      if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
      return { ok: true }
    }
    console.log(`[email:log] to=${msg.to} subject=${msg.subject}\n${msg.text}`)
    return { ok: true }
  } catch (err) {
    console.error("[email] failed", err)
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export function appUrl(path = ""): string {
  const base = ((env as { APP_URL?: string }).APP_URL ?? "").replace(/\/$/, "")
  return `${base}${path}`
}
