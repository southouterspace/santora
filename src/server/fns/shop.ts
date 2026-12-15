import { redirect } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { and, asc, desc, eq, ne, sql } from "drizzle-orm"
import { z } from "zod"
import { getCookie } from "@tanstack/react-start/server"
import { CART_COOKIE, cartKey, decodeCart } from "~/lib/cart-cookie"
import { resolvePrice } from "~/lib/pricing"
import { getSessionUser, requireShopper, requireUser } from "../auth"
import { flags } from "../flags"
import { db, schema } from "../db"
import { createOrder } from "../orders"
import { loadSettings } from "../settings-store"
import { buildQuote, isSoldOut, loadPricing } from "../store"

export const getCatalog = createServerFn({ method: "GET" }).handler(async () => {
  const [user, settings] = await Promise.all([getSessionUser(), loadSettings()])
  if (!user && !settings.publicCatalog) return { visible: false as const, products: [] }
  if (!flags.storefront && user?.role !== "admin") return { visible: false as const, products: [] }
  const [rows, pricing] = await Promise.all([
    db()
      .select()
      .from(schema.products)
      .where(eq(schema.products.active, true))
      .orderBy(asc(schema.products.sortOrder), asc(schema.products.name)),
    user ? loadPricing(user.id) : null,
  ])
  const products = rows
    .filter((p) => !(settings.inventory.hideSoldOut && isSoldOut(settings, p.stock)))
    .map((p) => {
      const price = resolvePrice(p.id, p.listPriceCents, pricing)
      return {
        id: p.id,
        name: p.name,
        strength: p.strength,
        optionLabel: p.optionLabel,
        category: p.category,
        description: p.description,
        listPriceCents: price.listPriceCents,
        priceCents: price.unitPriceCents,
        soldOut: isSoldOut(settings, p.stock),
        stock: settings.inventory.track ? p.stock : null,
      }
    })
  return { visible: true as const, canOrder: !!user, products }
})

const cartSchema = z.object({
  items: z
    .array(z.object({ productId: z.number().int(), quantity: z.number().int().min(0).max(999) }))
    .max(200),
  code: z.string().max(64).nullish(),
})

export const quoteCartFn = createServerFn({ method: "POST" })
  .validator(cartSchema)
  .handler(async ({ data }) => {
    const [user, settings] = await Promise.all([requireShopper(), loadSettings()])
    const built = await buildQuote(settings, user.id, data)
    return { ...built, shippingMode: settings.shipping.mode, taxLabel: settings.tax.label }
  })

export const getCheckoutInfo = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireShopper()
  const settings = await loadSettings()
  // Quote the cart from its cookie copy so the page renders with real lines and totals on first paint.
  const cart = decodeCart(getCookie(CART_COOKIE), user.id)
  const items = Object.entries(cart?.quantities ?? {}).map(([id, quantity]) => ({ productId: Number(id), quantity }))
  const code = cart?.code || null
  const [[u], built] = await Promise.all([
    db().select().from(schema.users).where(eq(schema.users.id, user.id)),
    items.length ? buildQuote(settings, user.id, { items, code }) : null,
  ])
  return {
    quote: built ? { ...built, shippingMode: settings.shipping.mode, taxLabel: settings.tax.label, key: cartKey(items, code) } : null,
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
    collectAddress: settings.shipping.collectAddress,
    payment: settings.payment,
    disclaimer: settings.compliance.disclaimer,
  }
})

const addressSchema = z.object({
  line1: z.string().trim().min(1, "Enter a street address").max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1, "Enter a city").max(100),
  state: z.string().trim().min(2, "Enter a state").max(50),
  postalCode: z.string().trim().min(3, "Enter a ZIP code").max(20),
})

export const placeOrder = createServerFn({ method: "POST" })
  .validator(
    cartSchema.extend({
      paymentMethod: z.enum(["zelle", "venmo"]),
      name: z.string().trim().min(1, "Enter your name").max(200),
      phone: z.string().trim().max(40).optional(),
      address: addressSchema.nullable(),
      saveAddress: z.boolean().optional(),
      note: z.string().trim().max(2000).optional(),
      acceptTerms: z.literal(true, { message: "Please accept the terms" }),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireShopper()
    const settings = await loadSettings()
    const res = await createOrder({ settings, userId: user.id, input: data, status: "awaiting_payment" })
    if ("error" in res) return res
    return { ok: true as const, orderNumber: res.orderNumber }
  })

export const getMyOrders = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireUser()
  return db()
    .select({
      orderNumber: schema.orders.orderNumber,
      status: schema.orders.status,
      totalCents: schema.orders.totalCents,
      createdAt: schema.orders.createdAt,
      trackingUrl: schema.orders.trackingUrl,
    })
    .from(schema.orders)
    .where(and(eq(schema.orders.userId, user.id), ne(schema.orders.status, "draft")))
    .orderBy(desc(schema.orders.createdAt))
})

export const getMyOrder = createServerFn({ method: "GET" })
  .validator(z.object({ orderNumber: z.string() }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    const d = db()
    const [order] = await d
      .select()
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.orderNumber, data.orderNumber),
          eq(schema.orders.userId, user.id),
          ne(schema.orders.status, "draft"),
        ),
      )
    if (!order) throw redirect({ to: "/orders" })
    const [items, events, settings] = await Promise.all([
      d.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
      d
        .select()
        .from(schema.orderEvents)
        .where(eq(schema.orderEvents.orderId, order.id))
        .orderBy(asc(schema.orderEvents.createdAt)),
      loadSettings(),
    ])
    // Customers never see cost or admin-only fields.
    const { costCents, shippingCostCents, adminNote, ...publicOrder } = order
    void costCents
    void shippingCostCents
    void adminNote
    return {
      order: publicOrder,
      items: items.map(({ unitCostCents, ...i }) => (void unitCostCents, i)),
      events: events.filter((e) => e.type !== "note"),
      payment: settings.payment,
      storeName: settings.storeName,
    }
  })

export const getAccount = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireUser()
  const [u] = await db().select().from(schema.users).where(eq(schema.users.id, user.id))
  return {
    name: u.name,
    email: u.email,
    phone: u.phone ?? "",
    line1: u.addressLine1 ?? "",
    line2: u.addressLine2 ?? "",
    city: u.city ?? "",
    state: u.state ?? "",
    postalCode: u.postalCode ?? "",
  }
})

export const updateAccount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(1).max(200),
      phone: z.string().trim().max(40),
      line1: z.string().trim().max(200),
      line2: z.string().trim().max(200),
      city: z.string().trim().max(100),
      state: z.string().trim().max(50),
      postalCode: z.string().trim().max(20),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    await db()
      .update(schema.users)
      .set({
        name: data.name,
        phone: data.phone || null,
        addressLine1: data.line1 || null,
        addressLine2: data.line2 || null,
        city: data.city || null,
        state: data.state || null,
        postalCode: data.postalCode || null,
      })
      .where(eq(schema.users.id, user.id))
    return { ok: true as const }
  })
