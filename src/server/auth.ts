import { flags } from "./flags"
import { redirect } from "@tanstack/react-router"
import { getRequest } from "@tanstack/react-start/server"
import { eq } from "drizzle-orm"
import { mayBeAdmin } from "./admins"
import { getAuth } from "./better-auth"
import { randomToken, sha256 } from "./crypto"
import { db, schema } from "./db"

export type SessionUser = {
  id: string
  email: string
  name: string
  role: "admin" | "customer"
}

/** The signed-in user for this request, via Better Auth. Null if signed out or not active. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({ headers: getRequest().headers })
  if (!session) return null
  const u = session.user as typeof session.user & { role?: string; status?: string }
  if (u.status && u.status !== "active") return null
  return { id: u.id, email: u.email, name: u.name, role: u.role === "admin" && mayBeAdmin(u.email) ? "admin" : "customer" }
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
  const ctx = await getAuth().$context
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
