import { flags } from "./flags"
import { redirect } from "@tanstack/react-router"
import { getRequest } from "@tanstack/react-start/server"
import { count, eq } from "drizzle-orm"
import { mayBeAdmin } from "./admins"
import { randomToken, sha256 } from "./crypto"
import { db, schema } from "./db"
import type { User } from "./schema"
import { clearViewerCookie, readViewerCookie, sessionToken, writeViewerCookie } from "./viewer-cookie"

// Better Auth is imported on demand: it is large, and most requests are answered from the viewer cookie.
const loadAuth = () => import("./better-auth").then((m) => m.getAuth())

export type SessionUser = Pick<User, "id" | "email" | "name"> & {
  role: "admin" | "customer"
}

export type Viewer = { user: SessionUser | null; hasPasskey: boolean }

async function countPasskeys(userId: string) {
  const [row] = await db().select({ n: count() }).from(schema.passkeys).where(eq(schema.passkeys.userId, userId))
  return (row?.n ?? 0) > 0
}

/** Who is signed in, plus whether they have a passkey. Answered from the signed viewer cookie when it
 *  matches the session token; otherwise asks Better Auth (and D1) and refreshes the cookie. */
export async function getViewerState(): Promise<Viewer> {
  const token = sessionToken()
  if (!token) {
    clearViewerCookie()
    return { user: null, hasPasskey: false }
  }
  if (flags.sessionCache) {
    const claims = await readViewerCookie<SessionUser>(token)
    if (claims) return { user: claims.u, hasPasskey: claims.pk }
  }
  const session = await (await loadAuth()).api.getSession({ headers: getRequest().headers })
  const u = session?.user as (NonNullable<typeof session>["user"] & Partial<Pick<User, "role" | "status">>) | undefined
  if (!u || (u.status && u.status !== "active")) {
    clearViewerCookie()
    return { user: null, hasPasskey: false }
  }
  const user: SessionUser = {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role === "admin" && mayBeAdmin(u.email) ? "admin" : "customer",
  }
  const hasPasskey = flags.passkeys ? await countPasskeys(user.id) : false
  if (flags.sessionCache) await writeViewerCookie(token, { u: user, pk: hasPasskey })
  return { user, hasPasskey }
}

/** The signed-in user for this request. Null if signed out or not active. */
export async function getSessionUser(): Promise<SessionUser | null> {
  return (await getViewerState()).user
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) throw redirect({ to: "/login" })
  return user
}

/** A signed-in customer who may shop. While the storefront flag is off, only admins can. */
export async function requireShopper(): Promise<SessionUser> {
  const user = await requireUser()
  if (!flags.storefront && user.role !== "admin") throw new Error("The store isn't open yet.")
  return user
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) throw redirect({ to: "/login" })
  if (user.role !== "admin") throw new Error("Not allowed")
  return user
}

/** Set (or replace) a user's password on their Better Auth credential account. */
export async function setUserPassword(userId: string, password: string) {
  const ctx = await (await loadAuth()).$context
  const hash = await ctx.password.hash(password)
  const accounts = await ctx.internalAdapter.findAccounts(userId)
  if (accounts.some((a) => a.providerId === "credential")) {
    await ctx.internalAdapter.updatePassword(userId, hash)
  } else {
    await ctx.internalAdapter.createAccount({ userId, providerId: "credential", accountId: userId, password: hash })
  }
}

/** Create a one-time invite link token. Returns the raw token for the URL. */
export async function issueInviteToken(userId: string) {
  const token = randomToken()
  await db()
    .insert(schema.authTokens)
    .values({ id: await sha256(token), userId, type: "invite", expiresAt: Date.now() + 14 * 86_400_000 })
  return token
}

export async function findValidInvite(token: string) {
  const [t] = await db()
    .select()
    .from(schema.authTokens)
    .where(eq(schema.authTokens.id, await sha256(token)))
    .limit(1)
  if (!t || t.usedAt || t.expiresAt < Date.now()) return null
  return t
}

/** True when the signed-in user is the one who used this invite link. */
export async function usedInviteBySignedInUser(token: string) {
  const user = await getSessionUser()
  if (!user) return false
  const [t] = await db()
    .select({ userId: schema.authTokens.userId, usedAt: schema.authTokens.usedAt })
    .from(schema.authTokens)
    .where(eq(schema.authTokens.id, await sha256(token)))
    .limit(1)
  return !!t?.usedAt && t.userId === user.id
}
