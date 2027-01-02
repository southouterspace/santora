import { waitUntil } from "cloudflare:workers"
import { and, eq, sql } from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"
import type { StoreSettings } from "~/lib/settings"
import { db, schema } from "./db"
import type { Order, OrderItem, PaymentMethod, ShipAddress } from "./schema"
import { sendNewOrderEmails } from "./emails"
import { buildQuote, type CartInput } from "./store"

export interface OrderInput extends CartInput {
  paymentMethod: PaymentMethod
  name: string
  phone?: string
  address: ShipAddress | null
  note?: string
  saveAddress?: boolean
  /** Whether the total on screen had the code taken off. Left out (an older open tab) counts as yes. */
  codeApplied?: boolean
}

export interface CreateOrderOptions {
  settings: StoreSettings
  userId: string
  input: OrderInput
  /** "draft" saves without taking stock, emailing, or giving it an order number customers see. */
  status: "draft" | "awaiting_payment"
  /** Update this draft instead of creating a new order. */
  draftId?: number
  /** Set when an admin creates the order for the customer. */
  adminName?: string
  adminNote?: string | null
}

export type CreateOrderResult =
  | { ok: true; id: number; orderNumber: string }
  | { error: string; refresh?: boolean }

export const draftNumber = (id: number) => `D-${id}`
export const orderNumberFor = (id: number) => `S-${1000 + id}`

/** Price, reserve stock, save, and email an order. Shared by customer checkout and admin drafts. */
export async function createOrder(opts: CreateOrderOptions): Promise<CreateOrderResult> {
  const { settings, userId, input, status } = opts
  const placing = status !== "draft"
  if (placing && settings.shipping.collectAddress && !input.address) return { error: "Enter a shipping address." }

  // Each D1 round trip is ~45 ms from most of the US, so independent reads run together and the
  // writes after the order row go in one batch.
  const d = db()
  const [{ quote, codeMessage, problems }, [u]] = await Promise.all([
    buildQuote(settings, userId, input),
    d.select().from(schema.users).where(eq(schema.users.id, userId)),
  ])
  // The signed-in user can come from a cookie up to 12 hours old, so confirm the account is still active here.
  if (placing && !opts.adminName && u?.status && u.status !== "active") {
    return { error: "This account is not active. Contact us for help." }
  }
  if (placing && problems.length) return { error: problems.join(" "), refresh: true }
  // A code that isn't accepted is left off, never a reason to refuse the order. The one exception is a code that
  // stopped working after it was applied: show the new, higher total before charging it.
  if (codeMessage && input.codeApplied !== false) {
    return { error: `${codeMessage} The total no longer includes it. You can still continue without it.`, refresh: true }
  }
  if (!quote.lines.length) return { error: placing ? "The order is empty." : "Add at least one product." }

  if (opts.draftId) {
    const [existing] = await d.select().from(schema.orders).where(eq(schema.orders.id, opts.draftId))
    if (!existing || existing.status !== "draft") return { error: "That draft was already placed or deleted.", refresh: true }
    if (existing.userId !== userId) return { error: "A draft can't be moved to another customer. Start a new one." }
  }

  // Reserve stock first so two orders can't both take the last unit.
  const reserved: Array<{ id: number; qty: number }> = []
  if (placing && settings.inventory.track) {
    for (const line of quote.lines) {
      const res = await d
        .update(schema.products)
        .set({ stock: sql`${schema.products.stock} - ${line.quantity}` })
        .where(
          and(
            eq(schema.products.id, line.productId),
            sql`(${schema.products.stock} IS NULL OR ${schema.products.stock} >= ${line.quantity})`,
          ),
        )
        .returning({ id: schema.products.id })
      if (!res.length) {
        for (const r of reserved) {
          await d
            .update(schema.products)
            .set({ stock: sql`${schema.products.stock} + ${r.qty}` })
            .where(and(eq(schema.products.id, r.id), sql`${schema.products.stock} IS NOT NULL`))
        }
        return { error: `${line.name} ${line.strength} just sold out. Please update the order.`, refresh: true }
      }
      reserved.push({ id: line.productId, qty: line.quantity })
    }
  }

  const values = {
    userId,
    status,
    listSubtotalCents: quote.listSubtotalCents,
    subtotalCents: quote.subtotalCents,
    discountCode: quote.discountCode,
    discountCents: quote.discountCents,
    shippingCents: quote.shippingCents,
    taxCents: quote.taxCents,
    totalCents: quote.totalCents,
    costCents: quote.costCents,
    paymentMethod: input.paymentMethod,
    customerName: input.name,
    customerEmail: u.email,
    customerPhone: input.phone || u.phone || null,
    shipAddress: input.address ?? null,
    customerNote: input.note || null,
    ...(opts.adminNote !== undefined ? { adminNote: opts.adminNote || null } : {}),
    ...(placing ? { createdAt: Date.now() } : {}),
  }

  // A new order needs its row id before it can get its number; a draft already has one.
  const id =
    opts.draftId ??
    (
      await d
        .insert(schema.orders)
        .values({ ...values, orderNumber: `tmp-${crypto.randomUUID()}` })
        .returning({ id: schema.orders.id })
    )[0].id
  const orderNumber = placing ? orderNumberFor(id) : draftNumber(id)

  const pay = input.paymentMethod === "venmo" ? "Venmo" : "Zelle"
  const message = !placing
    ? `${opts.draftId ? "Draft updated" : "Draft started"}${opts.adminName ? ` by ${opts.adminName}` : ""}.`
    : opts.adminName
      ? `Order placed by ${opts.adminName} for the customer. Waiting for ${pay} payment.`
      : `Order placed. Waiting for ${pay} payment.`

  const items = quote.lines.map((l) => ({
    orderId: id,
    productId: l.productId,
    name: l.name,
    strength: l.strength,
    quantity: l.quantity,
    listPriceCents: l.listPriceCents,
    unitPriceCents: l.unitPriceCents,
    unitCostCents: l.unitCostCents,
    discountCents: l.discountCents,
  }))
  const profile = {
    name: u.name || input.name,
    phone: input.phone || u.phone,
    ...(input.saveAddress && input.address
      ? {
          addressLine1: input.address.line1,
          addressLine2: input.address.line2 || null,
          city: input.address.city,
          state: input.address.state,
          postalCode: input.address.postalCode,
        }
      : {}),
  }

  // The rest goes in one round trip, applied as a single transaction.
  const saveOrder = d
    .update(schema.orders)
    .set(opts.draftId ? { ...values, orderNumber } : { orderNumber })
    .where(eq(schema.orders.id, id))
    .returning()
  // D1 allows 100 bound values per statement and a line has 9, so more than 11 lines need several inserts.
  const saveItems = Array.from({ length: Math.ceil(items.length / 10) }, (_, i) =>
    d
      .insert(schema.orderItems)
      .values(items.slice(i * 10, i * 10 + 10))
      .returning(),
  )
  // Draft history is noise once placed; customers never see "note" events.
  const logEvent = d.insert(schema.orderEvents).values({ orderId: id, type: placing ? "placed" : "note", message })
  const steps: BatchItem<"sqlite">[] = [
    saveOrder,
    ...(opts.draftId ? [d.delete(schema.orderItems).where(eq(schema.orderItems.orderId, id))] : []),
    ...saveItems,
    logEvent,
    ...(placing ? [d.update(schema.users).set(profile).where(eq(schema.users.id, userId))] : []),
  ]
  const results = await d.batch(steps as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]])
  const [final] = results[0] as Order[]
  const itemRows = saveItems.flatMap((s) => results[steps.indexOf(s)] as OrderItem[])

  if (placing) {
    // Send after the response; the shopper doesn't wait on the email provider.
    waitUntil(sendNewOrderEmails(settings, final, itemRows).catch((err: unknown) => console.error("[order email]", err)))
  }
  return { ok: true, id, orderNumber }
}
