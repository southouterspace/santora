import { requireMcpAuth } from "@better-auth/mcp"
import { createMcpHandler } from "@modelcontextprotocol/server"
import { and, eq } from "drizzle-orm"
import { mayBeAdmin } from "../admins"
import { getAuth } from "../better-auth"
import { db, schema } from "../db"
import { ACCOUNTS_SCOPE, mcpUrl } from "./config"
import { createAccountsServer } from "./tools"

// The server ChatGPT talks to, at /mcp. Loaded only when that path (or its sign-in metadata) is requested.

/**
 * The admin a token belongs to, or null. Checked in the database on every request, so removing someone as
 * admin, disabling their account or disconnecting ChatGPT in Settings works at once, not when the token expires.
 */
async function connectedAdmin(userId: unknown, clientId: unknown) {
  if (typeof userId !== "string" || typeof clientId !== "string") return null
  const [u] = await db()
    .select({ id: schema.users.id, email: schema.users.email, role: schema.users.role, status: schema.users.status })
    .from(schema.users)
    .innerJoin(schema.oauthConsent, and(eq(schema.oauthConsent.userId, schema.users.id), eq(schema.oauthConsent.clientId, clientId)))
    .where(eq(schema.users.id, userId))
    .limit(1)
  return u && u.role === "admin" && u.status === "active" && mayBeAdmin(u.email) ? u : null
}

const handler = createMcpHandler((ctx) => createAccountsServer(String(ctx.authInfo?.extra?.adminId)), {
  maxRequestBodySize: 256 * 1024,
})

export async function handleMcp(request: Request): Promise<Response> {
  return requireMcpAuth(
    getAuth(),
    async (req, claims) => {
      const admin = await connectedAdmin(claims.sub, claims.azp)
      if (!admin) {
        // 401 with a pointer to the sign-in details, so ChatGPT offers to connect again.
        const metadata = `${new URL(mcpUrl()).origin}/.well-known/oauth-protected-resource/mcp`
        return Response.json(
          { jsonrpc: "2.0", error: { code: -32000, message: "Connect again with a store admin account." }, id: null },
          { status: 401, headers: { "www-authenticate": `Bearer error="invalid_token", resource_metadata="${metadata}", scope="${ACCOUNTS_SCOPE}"` } },
        )
      }
      return handler.fetch(req, {
        authInfo: { token: "", clientId: String(claims.azp), scopes: [ACCOUNTS_SCOPE], extra: { adminId: admin.id } },
      })
    },
    { resource: mcpUrl(), requiredScopes: [ACCOUNTS_SCOPE] },
  )(request)
}
