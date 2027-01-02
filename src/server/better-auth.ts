import { waitUntil } from "cloudflare:workers"
import { cimd } from "@better-auth/cimd"
import { mcp } from "@better-auth/mcp"
import { passkey } from "@better-auth/passkey"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { admin, jwt, magicLink } from "better-auth/plugins"
import { tanstackStartCookies } from "better-auth/tanstack-start"
import { eq, sql } from "drizzle-orm"
import { normalizeEmail } from "../lib/email"
import { isListedAdmin, mayBeAdmin } from "./admins"
import { flags } from "./flags"
import { googleEnabled } from "./google"
import { VIEWER_COOKIE } from "./viewer-cookie"
import { chatGptClientOptions } from "./mcp/chatgpt-client"
import { ACCOUNTS_SCOPE, mcpUrl } from "./mcp/config"
import { hashPassword, verifyPassword } from "./crypto"
import { db, schema } from "./db"
import { sendAuthEmail, sendSignupRequestEmail } from "./emails"
import { loadSettings } from "./settings-store"
import { vars } from "./vars"

function appOrigin() {
  return (vars.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")
}

export { googleEnabled }

function createAuth() {
  const origin = appOrigin()
  return betterAuth({
    appName: "Santora Health",
    baseURL: origin,
    secret: vars.BETTER_AUTH_SECRET,
    trustedOrigins: [origin, "http://localhost:3000", "http://127.0.0.1:3000"],
    database: drizzleAdapter(db(), {
      provider: "sqlite",
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
        passkey: schema.passkeys,
        jwks: schema.jwks,
        oauthClient: schema.oauthClient,
        oauthResource: schema.oauthResource,
        oauthClientResource: schema.oauthClientResource,
        oauthRefreshToken: schema.oauthRefreshToken,
        oauthAccessToken: schema.oauthAccessToken,
        oauthConsent: schema.oauthConsent,
        oauthClientAssertion: schema.oauthClientAssertion,
      },
    }),
    // OAuth errors (expired link, cancelled consent) land on the sign-in page, not Better Auth's error page.
    onAPIError: { errorURL: "/login" },
    socialProviders: googleEnabled()
      ? {
          google: {
            clientId: vars.GOOGLE_CLIENT_ID!,
            clientSecret: vars.GOOGLE_CLIENT_SECRET!,
            prompt: "select_account",
            // Gmail ignores dots and +tags, so match the account stored under any spelling of the address.
            // Better Auth looks users up by exact email; without this, a dotted vs undotted address
            // looks like a new person and the invite-only rule turns them away.
            mapProfileToUser: async (profile) => {
              const stored = profile.email ? await findStoredEmail(profile.email) : null
              return stored ? { email: stored } : {}
            },
          },
        }
      : undefined,
    account: {
      // Google verifies the email, so a Google sign-in joins the existing (or invited) account with that email.
      accountLinking: { enabled: true, trustedProviders: ["google"], requireLocalEmailVerified: false },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      // Signed session cookie: getSession skips the D1 round trip for 5 minutes at a time.
      cookieCache: { enabled: flags.sessionCache, maxAge: 5 * 60 },
    },
    user: {
      additionalFields: {
        phone: { type: "string", required: false, input: true },
        status: { type: "string", required: false, input: false, defaultValue: "active" },
        termsAcceptedAt: { type: "number", required: false, input: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      // PBKDF2 via Web Crypto: Better Auth's default scrypt is too CPU-heavy for Workers.
      password: {
        hash: hashPassword,
        verify: ({ hash, password }) => verifyPassword(password, hash),
      },
      sendResetPassword: async ({ user, url }) => {
        await sendAuthEmail(await loadSettings(), user.email, user.name, url, "reset")
      },
    },
    // The jwt plugin's own token endpoint is not needed: ChatGPT gets tokens from /oauth2/token.
    disabledPaths: ["/token"],
    plugins: [
      admin({ defaultRole: "customer", adminRoles: ["admin"] }),
      magicLink({
        disableSignUp: true, // only existing customers can use sign-in links
        expiresIn: 60 * 15,
        sendMagicLink: async ({ email, url }) => {
          await sendAuthEmail(await loadSettings(), email, "", url, "magic")
        },
      }),
      ...(flags.passkeys
        ? [passkey({ rpID: new URL(origin).hostname, rpName: "Santora Health", origin })]
        : []),
      // Lets an admin connect ChatGPT to /mcp (src/server/mcp).
      ...(flags.chatgpt
        ? [
            jwt({ disableSettingJwtHeader: true }),
            mcp({
              loginPage: "/connect/login",
              consentPage: "/connect/consent",
              resource: mcpUrl(),
              scopes: ["openid", "email", "offline_access", ACCOUNTS_SCOPE],
            }),
            cimd(chatGptClientOptions()),
          ]
        : []),
      tanstackStartCookies(), // must be last
    ],
    databaseHooks: {
      user: {
        create: {
          // Self sign-up follows the store's sign-up setting. Admin-created users set their own status.
          before: async (user) => {
            const settings = await loadSettings()
            // Email sign-up is blocked earlier; this stops Google from creating accounts while invite-only.
            // Admins (ADMIN_EMAILS) can always create their account, e.g. with Google.
            if (!isListedAdmin(user.email) && (!flags.openSignup || settings.signupMode === "invite")) {
              throw new APIError("FORBIDDEN", { message: "Accounts are by invitation only." })
            }
            const u = user as typeof user & { status?: string; role?: string }
            // Only allowlisted emails (ADMIN_EMAILS) can hold the admin role.
            const role = isListedAdmin(u.email) ? "admin" : u.role === "admin" && !mayBeAdmin(u.email) ? "customer" : u.role
            const status = u.status
            const withRole = role ? { role } : {}
            if (status && status !== "active") return { data: { ...user, ...withRole } }
            return {
              data: {
                ...user,
                ...withRole,
                status: settings.signupMode === "approval" ? "pending" : "active",
                termsAcceptedAt: Date.now(),
              },
            }
          },
          after: async (user) => {
            const u = user as typeof user & { status?: string; phone?: string | null }
            if (u.status !== "pending" || !flags.signupEmails) return
            waitUntil(
              loadSettings()
                .then((s) => sendSignupRequestEmail(s, { name: u.name, email: u.email, phone: u.phone ?? null }))
                .catch((err: unknown) => console.error("[signup email]", err)),
            )
          },
        },
      },
      session: {
        create: {
          // Only active accounts can sign in, whatever the method.
          before: async (session) => {
            const [u] = await db()
              .select({ status: schema.users.status })
              .from(schema.users)
              .where(eq(schema.users.id, session.userId))
            if (u?.status === "pending") {
              throw new APIError("FORBIDDEN", { message: "Your account is waiting for approval." })
            }
            if (u?.status === "disabled") {
              throw new APIError("FORBIDDEN", { message: "This account is not active. Contact us for help." })
            }
            if (u?.status === "invited") {
              // First successful sign-in (e.g. a sign-in link) activates an invited account.
              await db().update(schema.users).set({ status: "active" }).where(eq(schema.users.id, session.userId))
            }
            await db().update(schema.users).set({ lastLoginAt: Date.now() }).where(eq(schema.users.id, session.userId))
            return { data: session }
          },
        },
      },
    },
    hooks: {
      // Changes that the signed viewer cookie caches (name, passkeys): drop it so the next page re-reads them.
      after: createAuthMiddleware(async (ctx) => {
        // Google's callback is a browser navigation: send errors back to the sign-in page as a
        // friendly message instead of showing raw JSON.
        const returned = ctx.context.returned
        if (ctx.path.startsWith("/callback/") && isErrorResponse(returned) && returned.statusCode >= 400) {
          const msg = returned.body?.message ?? returned.message ?? "error"
          throw ctx.redirect(`/login?error=${encodeURIComponent(msg)}`)
        }
        if (VIEWER_COOKIE_PATHS.some((p) => ctx.path.startsWith(p))) {
          ctx.setCookie(VIEWER_COOKIE, "", { path: "/", maxAge: 0 })
        }
      }),
      before: createAuthMiddleware(async (ctx) => {
        // Better Auth's admin endpoints must not grant the admin role outside ADMIN_EMAILS.
        if (ctx.path.startsWith("/admin/")) {
          const body = (ctx.body ?? {}) as { role?: unknown; email?: string; userId?: string; data?: { role?: unknown } }
          const roles = [body.role, body.data?.role].flat().filter(Boolean).map(String)
          if (roles.includes("admin")) {
            let email = body.email
            if (!email && body.userId) {
              const [t] = await db().select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, body.userId))
              email = t?.email
            }
            if (!mayBeAdmin(email)) throw new APIError("FORBIDDEN", { message: "Only allowlisted emails can be admins." })
          }
        }
        // Gmail ignores dots and +tags, so let people type their address either way.
        if (EMAIL_SIGN_IN_PATHS.has(ctx.path)) {
          const body = ctx.body as { email?: unknown } | undefined
          if (body && typeof body.email === "string") {
            const stored = await findStoredEmail(body.email)
            if (stored && stored !== body.email) return { context: { body: { ...body, email: stored } } }
          }
        }
        if (ctx.path === "/sign-up/email") {
          const settings = await loadSettings()
          if (!flags.openSignup || settings.signupMode === "invite") {
            throw new APIError("FORBIDDEN", { message: "Accounts are by invitation only." })
          }
        }
      }),
    },
  })
}

function isErrorResponse(v: unknown): v is { statusCode: number; message?: string; body?: { message?: string } } {
  return !!v && typeof v === "object" && typeof (v as { statusCode?: unknown }).statusCode === "number" && v instanceof Error
}

const VIEWER_COOKIE_PATHS = ["/passkey/verify-registration", "/passkey/delete", "/passkey/update", "/update-user", "/sign-out"]

const EMAIL_SIGN_IN_PATHS = new Set(["/sign-in/email", "/sign-in/magic-link", "/request-password-reset", "/forget-password"])

/** The email an account is stored under, when it differs from what was typed only by case or Gmail dots/+tags. */
async function findStoredEmail(typed: string): Promise<string | null> {
  const want = normalizeEmail(typed)
  const domain = want.slice(want.lastIndexOf("@") + 1)
  const domains = domain === "gmail.com" ? ["%@gmail.com", "%@googlemail.com"] : [`%@${domain}`]
  const rows = await db()
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(sql`lower(${schema.users.email}) like ${domains[0]} or lower(${schema.users.email}) like ${domains[1] ?? domains[0]}`)
  return rows.find((r) => normalizeEmail(r.email) === want)?.email ?? null
}

let instance: ReturnType<typeof createAuth> | null = null

export function getAuth() {
  instance ??= createAuth()
  return instance
}

export type Auth = ReturnType<typeof createAuth>
