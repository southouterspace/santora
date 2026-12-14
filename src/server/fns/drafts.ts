import { createServerFn } from "@tanstack/react-start"
import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"
import { resolvePrice } from "~/lib/pricing"
import { requireAdmin } from "../auth"
import { db, schema } from "../db"
import { flags } from "../flags"
import { createOrder } from "../orders"
import { loadSettings } from "../settings-store"
import { buildQuote, isSoldOut, loadPricing } from "../store"

// Admin-made orders: an admin builds an order for a customer at that customer's prices, saves it
// as a draft (customers never see drafts), then places it for them as a normal awaiting-payment
// order with its own order number and the usual emails.

async function requireDrafts() {
  const admin = await requireAdmin()
  if (!flags.draftOrders) throw new Error("Draft orders are turned off.")
  return admin
}

export const adminDraftSetup = createServerFn({ method: "GET" })
  .validator(z.object({ draftId: z.number().int().optional(), customerId: z.string().optional() }))
  .handler(async ({ data }) => {
    await requireDrafts()
    const d = db()
    const settings = await loadSettings()
    const customers = await d
      .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
      .from(schema.users)
      .where(and(ne(schema.users.status, "disabled"), ne(schema.users.status, "pending")))
      .orderBy(asc(schema.users.name))
    let draft = null
    if (data.draftId) {
      const [o] = await d.select().from(schema.orders).where(eq(schema.orders.id, data.draftId))
      if (o && o.status === "draft") {
        const items = await d.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, o.id))
        draft = {
          id: o.id,
          orderNumber: o.orderNumber,
          userId: o.userId,
          code: o.discountCode ?? "",
          paymentMethod: (o.paymentMethod ?? "venmo") as "venmo" | "zelle",
          name: o.customerName,
          phone: o.customerPhone ?? "",
          address: o.shipAddress,
          note: o.customerNote ?? "",
          adminNote: o.adminNote ?? "",
          items: items.filter((i) => i.productId).map((i) => ({ productId: i.productId as number, quantity: i.quantity })),
        }
      }
    }
    return {
      customers,
      draft,
      collectAddress: settings.shipping.collectAddress,
      payment: { venmo: !!settings.payment.venmoHandle, zelle: !!(settings.payment.zellePhone || settings.payment.zelleEmail) },
    }
  })

export const adminCustomerCatalog = createServerFn({ method: "GET" })
  .validator(z.object({ userId: z.string() }))
  .handler(async ({ data }) => {
    await requireDrafts()
    const d = db()
    const settings = await loadSettings()
    const [u] = await d.select().from(schema.users).where(eq(schema.users.id, data.userId))
    if (!u) throw new Error("Customer not found")
    const [rows, pricing] = await Promise.all([
      d
        .select()
        .from(schema.products)
        .where(eq(schema.products.active, true))
        .orderBy(asc(schema.products.sortOrder), asc(schema.products.name)),
      loadPricing(u.id),
    ])
    return {
      profile: {
        name: u.name,
        email: u.email,
        phone: u.phone ?? "",
        line1: u.addressLine1 ?? "",
        line2: u.addressLine2 ?? "",
        city: u.city ?? "",
        state: u.state ?? "",
        postalCode: u.postalCode ?? "",
      },
      products: rows.map((p) => {
        const price = resolvePrice(p.id, p.listPriceCents, pricing)
        return {
          id: p.id,
          name: p.name,
          strength: p.strength,
          category: p.category,
          listPriceCents: price.listPriceCents,
          priceCents: price.unitPriceCents,
          soldOut: isSoldOut(settings, p.stock),
          stock: settings.inventory.track ? p.stock : null,
        }
      }),
    }
  })

const itemsSchema = z
  .array(z.object({ productId: z.number().int(), quantity: z.number().int().min(0).max(999) }))
  .max(200)

export const adminQuote = createServerFn({ method: "POST" })
  .validator(z.object({ userId: z.string(), items: itemsSchema, code: z.string().max(64).nullish() }))
  .handler(async ({ data }) => {
    await requireDrafts()
    const settings = await loadSettings()
    return buildQuote(settings, data.userId, data)
  })

const addressSchema = z.object({
  line1: z.string().trim().min(1, "Enter a street address").max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1, "Enter a city").max(100),
  state: z.string().trim().min(2, "Enter a state").max(50),
  postalCode: z.string().trim().min(3, "Enter a ZIP code").max(20),
})

export const adminSaveOrder = createServerFn({ method: "POST" })
  .validator(
    z.object({
      draftId: z.number().int().optional(),
      userId: z.string().min(1, "Pick a customer"),
      items: itemsSchema,
      code: z.string().max(64).nullish(),
      paymentMethod: z.enum(["zelle", "venmo"]),
      name: z.string().trim().min(1, "Enter the customer's name").max(200),
      phone: z.string().trim().max(40).optional(),
      address: addressSchema.nullable(),
      note: z.string().trim().max(2000).optional(),
      adminNote: z.string().trim().max(2000).optional(),
      place: z.boolean(),
    }),
  )
  .handler(async ({ data }) => {
    const admin = await requireDrafts()
    const settings = await loadSettings()
    return createOrder({
      settings,
      userId: data.userId,
      input: data,
      status: data.place ? "awaiting_payment" : "draft",
      draftId: data.draftId,
      adminName: admin.name || admin.email,
      adminNote: data.adminNote ?? null,
    })
  })

export const adminDeleteDraft = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    await requireDrafts()
    const d = db()
    const [o] = await d.select().from(schema.orders).where(eq(schema.orders.id, data.id))
    if (!o || o.status !== "draft") return { error: "Only drafts can be deleted." }
    await d.delete(schema.orderEvents).where(eq(schema.orderEvents.orderId, o.id))
    await d.delete(schema.orderItems).where(eq(schema.orderItems.orderId, o.id))
    await d.delete(schema.orders).where(eq(schema.orders.id, o.id))
    return { ok: true as const }
  })
