import { and, eq, sql } from "drizzle-orm"
import type { StoreSettings } from "~/lib/settings"
import { db, schema } from "./db"
import { sendNewOrderEmails } from "./emails"
import { buildQuote, type CartInput } from "./store"

export interface ShipAddress {
  line1: string
  line2?: string
  city: string
  state: string
  postalCode: string
}

export interface OrderInput extends CartInput {
  paymentMethod: "zelle" | "venmo"
  name: string
  phone?: string
  address: ShipAddress | null
  note?: string
  saveAddress?: boolean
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

  const { quote, codeMessage, problems } = await buildQuote(settings, userId, input)
  if (placing && problems.length) return { error: problems.join(" "), refresh: true }
  if (input.code?.trim() && codeMessage) return { error: codeMessage }
  if (!quote.lines.length) return { error: placing ? "The order is empty." : "Add at least one product." }

  const d = db()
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

  const [u] = await d.select().from(schema.users).where(eq(schema.users.id, userId))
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

  let id: number
  if (opts.draftId) {
    id = opts.draftId
    await d.update(schema.orders).set(values).where(eq(schema.orders.id, id))
    await d.delete(schema.orderItems).where(eq(schema.orderItems.orderId, id))
  } else {
    const [row] = await d
      .insert(schema.orders)
      .values({ ...values, orderNumber: `tmp-${crypto.randomUUID()}` })
      .returning({ id: schema.orders.id })
    id = row.id
  }
  const orderNumber = placing ? orderNumberFor(id) : draftNumber(id)
  const [final] = await d.update(schema.orders).set({ orderNumber }).where(eq(schema.orders.id, id)).returning()

  const items = await d
    .insert(schema.orderItems)
    .values(
      quote.lines.map((l) => ({
        orderId: id,
        productId: l.productId,
        name: l.name,
        strength: l.strength,
        quantity: l.quantity,
        listPriceCents: l.listPriceCents,
        unitPriceCents: l.unitPriceCents,
        unitCostCents: l.unitCostCents,
        discountCents: l.discountCents,
      })),
    )
    .returning()

  const pay = input.paymentMethod === "venmo" ? "Venmo" : "Zelle"
  const message = !placing
    ? `${opts.draftId ? "Draft updated" : "Draft started"}${opts.adminName ? ` by ${opts.adminName}` : ""}.`
    : opts.adminName
      ? `Order placed by ${opts.adminName} for the customer. Waiting for ${pay} payment.`
      : `Order placed. Waiting for ${pay} payment.`
  // Draft history is noise once placed; customers never see "note" events.
  await d.insert(schema.orderEvents).values({ orderId: id, type: placing ? "placed" : "note", message })

  if (placing) {
    await d
      .update(schema.users)
      .set({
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
      })
      .where(eq(schema.users.id, userId))
    await sendNewOrderEmails(settings, final, items)
  }
  return { ok: true, id, orderNumber }
}
