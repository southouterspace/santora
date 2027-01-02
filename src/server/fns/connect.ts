import { createServerFn } from "@tanstack/react-start"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { getSessionUser, requireAdmin } from "../auth"
import { db, schema } from "../db"
import { flags } from "../flags"
import { mcpUrl } from "../mcp/config"
import { vars } from "../vars"

/** Who is asking for access, from the signed request Better Auth sent the browser here with. */
export const getConnectRequest = createServerFn({ method: "GET" })
  .validator(z.object({ request: z.string().max(8000) }))
  .handler(async ({ data }) => {
    if (!flags.chatgpt) return { valid: false as const }
    const { verifyOAuthQueryParams } = await import("@better-auth/oauth-provider")
    if (!vars.BETTER_AUTH_SECRET || !(await verifyOAuthQueryParams(data.request, vars.BETTER_AUTH_SECRET))) return { valid: false as const }
    const user = await getSessionUser()
    if (!user) return { valid: false as const }
    return {
      valid: true as const,
      email: user.email,
      isAdmin: user.role === "admin",
      returnsTo: new URL(new URLSearchParams(data.request).get("redirect_uri") ?? "").host,
    }
  })

/** The address to give ChatGPT, and whether this admin has connected it. */
export const getChatGptConnection = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireAdmin()
  if (!flags.chatgpt) return null
  const rows = await db().select({ id: schema.oauthConsent.id }).from(schema.oauthConsent).where(eq(schema.oauthConsent.userId, user.id)).limit(1)
  return { url: mcpUrl(), connected: rows.length > 0 }
})

/** Ends this admin's ChatGPT access right away: /mcp checks the consent on every request. */
export const disconnectChatGpt = createServerFn({ method: "POST" }).handler(async () => {
  const user = await requireAdmin()
  const d = db()
  await d.batch([
    d.delete(schema.oauthConsent).where(eq(schema.oauthConsent.userId, user.id)),
    d.delete(schema.oauthAccessToken).where(eq(schema.oauthAccessToken.userId, user.id)),
    d.delete(schema.oauthRefreshToken).where(eq(schema.oauthRefreshToken.userId, user.id)),
  ])
  return { ok: true as const }
})
