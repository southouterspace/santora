import { createServerFn } from "@tanstack/react-start"
import { getCookie, getRequest, getRequestUrl, setCookie } from "@tanstack/react-start/server"
import { count, eq } from "drizzle-orm"
import { z } from "zod"
import { mayBeAdmin } from "../admins"
import { findValidInvite, getViewerState, setUserPassword, usedInviteBySignedInUser } from "../auth"
import { googleEnabled } from "../google"
import { db, schema } from "../db"
import { flags } from "../flags"
import { loadSettings } from "../settings-store"
import { CART_COOKIE, decodeCart } from "~/lib/cart-cookie"

const AGE_COOKIE = "santora_age_ok"

function isHttps() {
  try {
    return getRequestUrl().protocol === "https:"
  } catch {
    return true
  }
}

/** Everything the layout needs on every page: who is signed in, flags, and public store settings. */
export const getViewer = createServerFn({ method: "GET" }).handler(async () => {
  const [{ user, hasPasskey }, settings] = await Promise.all([getViewerState(), loadSettings()])
  return {
    user,
    hasPasskey,
    flags,
    googleSignIn: googleEnabled(),
    ageConfirmed: getCookie(AGE_COOKIE) === "1",
    cart: decodeCart(getCookie(CART_COOKIE), user?.id ?? null),
    store: {
      storeName: settings.storeName,
      tagline: settings.tagline,
      signupMode: flags.openSignup ? settings.signupMode : ("invite" as const),
      publicCatalog: settings.publicCatalog,
      supportEmail: settings.supportEmail,
      timezone: settings.timezone,
      compliance: settings.compliance,
    },
    copy: settings.copy,
  }
})

export const confirmAge = createServerFn({ method: "POST" }).handler(async () => {
  setCookie(AGE_COOKIE, "1", { path: "/", maxAge: 365 * 86_400, sameSite: "lax", secure: isHttps() })
  return { ok: true }
})

const email = z.string().trim().toLowerCase().email("Enter a valid email")
const password = z.string().min(8, "Use at least 8 characters").max(200)

async function adminCount() {
  const [{ n }] = await db().select({ n: count() }).from(schema.users).where(eq(schema.users.role, "admin"))
  return n
}

// Once an admin exists, setup never reopens, so remember that in this isolate instead of asking D1 on every /login.
let setupDone = false

/** True until the first admin account exists. */
export const getSetupState = createServerFn({ method: "GET" }).handler(async () => {
  if (!setupDone) setupDone = (await adminCount()) > 0
  return { needsSetup: !setupDone }
})

export const setupAdmin = createServerFn({ method: "POST" })
  .validator(z.object({ name: z.string().trim().min(1), email, password }))
  .handler(async ({ data }) => {
    if ((await adminCount()) > 0) return { error: "Setup is already done. Sign in instead." }
    if (!mayBeAdmin(data.email)) return { error: "This email isn't allowed to own the store." }
    const d = db()
    const [existing] = await d.select().from(schema.users).where(eq(schema.users.email, data.email))
    const id = existing?.id ?? crypto.randomUUID()
    if (existing) {
      await d.update(schema.users).set({ role: "admin", status: "active", name: data.name }).where(eq(schema.users.id, id))
    } else {
      await d
        .insert(schema.users)
        .values({ id, email: data.email, name: data.name, role: "admin", status: "active", emailVerified: true })
    }
    await setUserPassword(id, data.password)
    await (await import("../better-auth")).getAuth().api.signInEmail({
      body: { email: data.email, password: data.password },
      headers: getRequest().headers,
    })
    return { ok: true as const, userId: id }
  })

export const getInviteInfo = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string() }))
  .handler(async ({ data }) => {
    const t = await findValidInvite(data.token)
    // `mine`: the signed-in user already used this link (e.g. they refreshed the passkey step).
    if (!t) return { valid: false as const, mine: await usedInviteBySignedInUser(data.token) }
    const [u] = await db().select().from(schema.users).where(eq(schema.users.id, t.userId))
    return { valid: true as const, email: u?.email ?? "", name: u?.name ?? "" }
  })

export const redeemInvite = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string(),
      password,
      acceptTerms: z.literal(true, { message: "Please accept the terms" }),
    }),
  )
  .handler(async ({ data }) => {
    const t = await findValidInvite(data.token)
    if (!t) return { error: "This link has expired or was already used. Ask for a new one." }
    const d = db()
    const [u] = await d.select().from(schema.users).where(eq(schema.users.id, t.userId))
    if (!u) return { error: "Account not found." }
    await setUserPassword(u.id, data.password)
    await d
      .update(schema.users)
      .set({ status: "active", emailVerified: true, termsAcceptedAt: Date.now() })
      .where(eq(schema.users.id, u.id))
    await d.update(schema.authTokens).set({ usedAt: Date.now() }).where(eq(schema.authTokens.id, t.id))
    await (await import("../better-auth")).getAuth().api.signInEmail({
      body: { email: u.email, password: data.password },
      headers: getRequest().headers,
    })
    return { ok: true as const, userId: u.id }
  })
