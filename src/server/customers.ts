import { waitUntil } from "cloudflare:workers"
import { and, asc, desc, eq, sql } from "drizzle-orm"
import type { PriceRule } from "~/lib/pricing"
import { isListedAdmin } from "./admins"
import { issueInviteToken } from "./auth"
import { db, schema } from "./db"
import { appUrl } from "./email"
import { sendApprovedEmail, sendAuthEmail } from "./emails"
import { flags } from "./flags"
import type { User } from "./schema"
import { loadSettings } from "./settings-store"

// Customer account operations shared by the admin pages (fns/admin.ts) and ChatGPT (mcp/tools.ts).
// Callers check that the person is an admin first.

export async function listCustomers() {
  return db()
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      phone: schema.users.phone,
      status: schema.users.status,
      percentOff: schema.users.percentOff,
      tierName: schema.tiers.name,
      tierPercentOff: schema.tiers.percentOff,
      lastLoginAt: schema.users.lastLoginAt,
      createdAt: schema.users.createdAt,
      orders: sql<number>`(SELECT COUNT(*) FROM orders o WHERE o.user_id = ${schema.users.id} AND o.status != 'cancelled')`,
      spentCents: sql<number>`(SELECT COALESCE(SUM(o.total_cents), 0) FROM orders o WHERE o.user_id = ${schema.users.id} AND o.paid_at IS NOT NULL AND o.status != 'cancelled')`,
      overrides: sql<number>`(SELECT COUNT(*) FROM customer_prices cp WHERE cp.user_id = ${schema.users.id})`,
    })
    .from(schema.users)
    .leftJoin(schema.tiers, eq(schema.tiers.id, schema.users.tierId))
    .where(eq(schema.users.role, "customer"))
    .orderBy(desc(schema.users.createdAt))
}

export async function listTiers() {
  return db().select().from(schema.tiers).orderBy(asc(schema.tiers.percentOff))
}

export async function findCustomer(id: string) {
  const [u] = await db().select().from(schema.users).where(and(eq(schema.users.id, id), eq(schema.users.role, "customer")))
  return u ?? null
}

type CustomerValues = Pick<User, "name" | "email" | "phone" | "tierId" | "percentOff" | "notes">

async function emailTaken(email: string, exceptId?: string) {
  const [clash] = await db().select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email))
  return !!clash && clash.id !== exceptId
}

const EMAIL_TAKEN = { error: "Another account already uses that email." }

/** Create an invited account and its invite link, and email the link if asked. */
export async function createCustomer(values: CustomerValues, sendInvite: boolean) {
  if (await emailTaken(values.email)) return EMAIL_TAKEN
  const [u] = await db()
    .insert(schema.users)
    // An allowlisted email (ADMIN_EMAILS) becomes an admin; everyone else is a customer.
    .values({ ...values, id: crypto.randomUUID(), status: "invited", role: isListedAdmin(values.email) ? "admin" : "customer" })
    .returning()
  return { ok: true as const, id: u.id, ...(await sendAccountLink(u, sendInvite)) }
}

export async function updateCustomer(id: string, values: Partial<CustomerValues> & { status?: string }) {
  const d = db()
  if (values.email && (await emailTaken(values.email, id))) return EMAIL_TAKEN
  if (values.status === "active") {
    // Only the pending -> active change is an approval, and only the request that makes it sends the email.
    const [approved] = await d
      .update(schema.users)
      .set({ status: "active" })
      .where(and(eq(schema.users.id, id), eq(schema.users.role, "customer"), eq(schema.users.status, "pending")))
      .returning()
    if (approved && flags.signupEmails) {
      const to = { name: values.name ?? approved.name, email: values.email ?? approved.email }
      waitUntil(loadSettings().then((s) => sendApprovedEmail(s, to)).catch((err: unknown) => console.error("[approved email]", err)))
    }
  }
  await d.update(schema.users).set(values).where(and(eq(schema.users.id, id), eq(schema.users.role, "customer")))
  if (values.status === "disabled") {
    await d.delete(schema.sessions).where(eq(schema.sessions.userId, id))
    // An unused invite link would turn the account back on.
    await d.delete(schema.authTokens).where(eq(schema.authTokens.userId, id))
  }
  return { ok: true as const, id }
}

/** A link that lets the customer set a new password (first time or reset). Works for 14 days, once. */
export async function sendAccountLink(u: Pick<User, "id" | "email" | "name">, send: boolean) {
  const link = appUrl(`/account-link/${await issueInviteToken(u.id)}`)
  const emailed = send ? (await sendAuthEmail(await loadSettings(), u.email, u.name, link, "invite")).ok : false
  return { link, emailed }
}

/** Set special prices for a customer. A null rule clears them, so the products follow the customer's default. */
export async function setCustomerPrices(userId: string, productIds: number[], rule: PriceRule | null) {
  const d = db()
  for (const productId of productIds) {
    if (!rule) {
      await d
        .delete(schema.customerPrices)
        .where(and(eq(schema.customerPrices.userId, userId), eq(schema.customerPrices.productId, productId)))
    } else {
      await d
        .insert(schema.customerPrices)
        .values({ userId, productId, ...rule, updatedAt: Date.now() })
        .onConflictDoUpdate({
          target: [schema.customerPrices.userId, schema.customerPrices.productId],
          set: { ...rule, updatedAt: Date.now() },
        })
    }
  }
}
