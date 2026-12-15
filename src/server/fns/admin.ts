import { isListedAdmin } from "../admins"
import { createServerFn } from "@tanstack/react-start"
import { and, asc, count, desc, eq, gte, isNotNull, like, lte, ne, or, sql, sum } from "drizzle-orm"
import { z } from "zod"
import { resolvePrice } from "~/lib/pricing"
import { canChangeStatus } from "~/lib/order-status"
import { RANGE_KEYS, groupByBucket, rangeBounds, totals, type ProfitOrder } from "~/lib/profit"
import { DEFAULT_SETTINGS, type StoreSettings } from "~/lib/settings"
import { parseTrackingInput, trackingUrlFor } from "~/lib/tracking"
import { issueInviteToken, requireAdmin } from "../auth"
import { db, schema } from "../db"
import { appUrl } from "../email"
import { sendAuthEmail, sendStatusEmail } from "../emails"
import { loadSettings, saveSettings } from "../settings-store"
import { loadPricing } from "../store"
import { refreshOrderTracking } from "../tracking"

// ---------- Dashboard ----------

const COUNTED = sql`${schema.orders.paidAt} IS NOT NULL AND ${schema.orders.status} != 'cancelled'`

export const getDashboard = createServerFn({ method: "GET" })
  .validator(
    z.object({
      range: z.enum(RANGE_KEYS),
      bucket: z.enum(["day", "month", "year"]),
    }),
  )
  .handler(async ({ data }) => {
    await requireAdmin()
    const settings = await loadSettings()
    const d = db()
    const { from, to } = rangeBounds(data.range, settings.timezone)
    const range = and(sql`${COUNTED}`, gte(schema.orders.paidAt, from), lte(schema.orders.paidAt, to))

    const rows = await d
      .select({
        id: schema.orders.id,
        orderNumber: schema.orders.orderNumber,
        userId: schema.orders.userId,
        customerName: schema.orders.customerName,
        paidAt: schema.orders.paidAt,
        subtotalCents: schema.orders.subtotalCents,
        discountCents: schema.orders.discountCents,
        shippingCents: schema.orders.shippingCents,
        taxCents: schema.orders.taxCents,
        costCents: schema.orders.costCents,
        shippingCostCents: schema.orders.shippingCostCents,
        refundCents: schema.orders.refundCents,
        missingCost: sql<number>`EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = ${schema.orders.id} AND oi.unit_cost_cents IS NULL)`,
      })
      .from(schema.orders)
      .where(range)
      .orderBy(desc(schema.orders.paidAt))

    const orders: ProfitOrder[] = rows.map((r) => ({ ...r, paidAt: r.paidAt!, missingCost: !!r.missingCost }))

    const productRows = await d
      .select({
        name: schema.orderItems.name,
        strength: schema.orderItems.strength,
        units: sum(schema.orderItems.quantity).mapWith(Number),
        revenue: sql<number>`SUM(${schema.orderItems.unitPriceCents} * ${schema.orderItems.quantity} - ${schema.orderItems.discountCents})`,
        cost: sql<number>`SUM(COALESCE(${schema.orderItems.unitCostCents}, 0) * ${schema.orderItems.quantity})`,
      })
      .from(schema.orderItems)
      .innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
      .where(range)
      .groupBy(schema.orderItems.name, schema.orderItems.strength)

    const byCustomer = new Map<string, ProfitOrder[]>()
    for (const o of orders) byCustomer.set(o.userId, [...(byCustomer.get(o.userId) ?? []), o])

    const [awaiting] = await d
      .select({ n: count(), total: sum(schema.orders.totalCents).mapWith(Number) })
      .from(schema.orders)
      .where(eq(schema.orders.status, "awaiting_payment"))
    const [toShip] = await d.select({ n: count() }).from(schema.orders).where(eq(schema.orders.status, "paid"))

    return {
      timezone: settings.timezone,
      totals: totals(orders),
      buckets: groupByBucket(orders, data.bucket, settings.timezone),
      products: productRows
        .map((p) => ({ ...p, profit: p.revenue - p.cost }))
        .sort((a, b) => b.profit - a.profit),
      customers: [...byCustomer.values()]
        .map((list) => ({ userId: list[0].userId, name: list[0].customerName, ...totals(list) }))
        .sort((a, b) => b.profitCents - a.profitCents),
      orders,
      awaiting: { count: awaiting.n, totalCents: awaiting.total ?? 0 },
      toShip: toShip.n,
    }
  })

// ---------- Products ----------

export const adminListProducts = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin()
  return db().select().from(schema.products).orderBy(asc(schema.products.sortOrder), asc(schema.products.name))
})

const productInput = z.object({
  id: z.number().int().optional(),
  name: z.string().trim().min(1, "Enter a name").max(200),
  strength: z.string().trim().max(100),
  category: z.string().trim().max(100),
  description: z.string().trim().max(2000).nullable(),
  sku: z.string().trim().max(100).nullable(),
  listPriceCents: z.number().int().min(0),
  costCents: z.number().int().min(0).nullable(),
  stock: z.number().int().nullable(),
  active: z.boolean(),
  sortOrder: z.number().int(),
  optionLabel: z.string().trim().max(40).nullable().optional(),
})

export const saveProduct = createServerFn({ method: "POST" })
  .validator(productInput)
  .handler(async ({ data }) => {
    await requireAdmin()
    const { id, optionLabel, ...values } = data
    const d = db()
    let savedId = id
    if (id) {
      await d.update(schema.products).set({ ...values, updatedAt: Date.now() }).where(eq(schema.products.id, id))
    } else {
      const [p] = await d.insert(schema.products).values(values).returning()
      savedId = p.id
    }
    // The option label belongs to the whole product, so keep every option of the same name in step.
    if (optionLabel !== undefined) {
      await d
        .update(schema.products)
        .set({ optionLabel: optionLabel || null })
        .where(sql`lower(trim(${schema.products.name})) = ${values.name.trim().toLowerCase()}`)
    }
    return { ok: true as const, id: savedId! }
  })

export const deleteProduct = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    const d = db()
    const [{ n }] = await d
      .select({ n: count() })
      .from(schema.orderItems)
      .where(eq(schema.orderItems.productId, data.id))
    if (n > 0) {
      // Keep history intact: hide products that have been ordered instead of deleting them.
      await d.update(schema.products).set({ active: false }).where(eq(schema.products.id, data.id))
      return { ok: true as const, hidden: true }
    }
    await d.delete(schema.products).where(eq(schema.products.id, data.id))
    return { ok: true as const, hidden: false }
  })

export const bulkAdjustPrices = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ids: z.array(z.number().int()).min(1),
      field: z.enum(["listPriceCents", "costCents"]),
      percent: z.number().min(-90).max(500),
    }),
  )
  .handler(async ({ data }) => {
    await requireAdmin()
    const col = data.field === "listPriceCents" ? schema.products.listPriceCents : schema.products.costCents
    const factor = 1 + data.percent / 100
    await db()
      .update(schema.products)
      .set({ [data.field]: sql`CAST(ROUND(${col} * ${factor}) AS INTEGER)`, updatedAt: Date.now() })
      .where(sql`${schema.products.id} IN (${sql.join(data.ids.map((i) => sql`${i}`), sql`, `)})`)
    return { ok: true as const }
  })

/** Set list price and/or cost to exact amounts. Cost can be cleared with null. */
export const bulkSetPrices = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        ids: z.array(z.number().int()).min(1),
        listPriceCents: z.number().int().min(0).max(100_000_00).optional(),
        costCents: z.number().int().min(0).max(100_000_00).nullable().optional(),
      })
      .refine((d) => d.listPriceCents !== undefined || d.costCents !== undefined, "Nothing to change"),
  )
  .handler(async ({ data }) => {
    await requireAdmin()
    const set: Partial<typeof schema.products.$inferInsert> = { updatedAt: Date.now() }
    if (data.listPriceCents !== undefined) set.listPriceCents = data.listPriceCents
    if (data.costCents !== undefined) set.costCents = data.costCents
    await db()
      .update(schema.products)
      .set(set)
      .where(sql`${schema.products.id} IN (${sql.join(data.ids.map((i) => sql`${i}`), sql`, `)})`)
    return { ok: true as const }
  })

// ---------- Customers & pricing ----------

export const adminListCustomers = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin()
  const d = db()
  const rows = await d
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
  const tiers = await d.select().from(schema.tiers).orderBy(asc(schema.tiers.percentOff))
  return { customers: rows, tiers }
})

export const adminGetCustomer = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    const d = db()
    const [u] = await d.select().from(schema.users).where(eq(schema.users.id, data.id))
    if (!u || u.role !== "customer") throw new Error("Customer not found")
    const [products, pricing, tiers, orders] = await Promise.all([
      d.select().from(schema.products).orderBy(asc(schema.products.sortOrder), asc(schema.products.name)),
      loadPricing(u.id),
      d.select().from(schema.tiers).orderBy(asc(schema.tiers.percentOff)),
      d
        .select({
          id: schema.orders.id,
          orderNumber: schema.orders.orderNumber,
          status: schema.orders.status,
          totalCents: schema.orders.totalCents,
          createdAt: schema.orders.createdAt,
        })
        .from(schema.orders)
        .where(eq(schema.orders.userId, u.id))
        .orderBy(desc(schema.orders.createdAt))
        .limit(50),
    ])
    return {
      customer: u,
      tiers,
      orders,
      products: products.map((p) => {
        const resolved = resolvePrice(p.id, p.listPriceCents, pricing)
        const rule = pricing.overrides[p.id] ?? null
        return {
          id: p.id,
          name: p.name,
          strength: p.strength,
          category: p.category,
          active: p.active,
          listPriceCents: p.listPriceCents,
          costCents: p.costCents,
          priceCents: resolved.unitPriceCents,
          source: resolved.source,
          rule,
        }
      }),
    }
  })

const customerInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Enter a name").max(200),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone: z.string().trim().max(40).nullable(),
  tierId: z.number().int().nullable(),
  percentOff: z.number().min(0).max(100).nullable(),
  notes: z.string().trim().max(4000).nullable(),
  status: z.enum(["invited", "pending", "active", "disabled"]).optional(),
  sendInvite: z.boolean().optional(),
})

export const saveCustomer = createServerFn({ method: "POST" })
  .validator(customerInput)
  .handler(async ({ data }) => {
    await requireAdmin()
    const d = db()
    const { id, sendInvite, ...values } = data
    const [clash] = await d.select().from(schema.users).where(eq(schema.users.email, values.email))
    if (clash && clash.id !== id) return { error: "Another account already uses that email." }
    if (id) {
      await d.update(schema.users).set(values).where(and(eq(schema.users.id, id), eq(schema.users.role, "customer")))
      if (values.status === "disabled") await d.delete(schema.sessions).where(eq(schema.sessions.userId, id))
      return { ok: true as const, id, inviteLink: null, emailed: false }
    }
    const [u] = await d
      .insert(schema.users)
      // An allowlisted email (ADMIN_EMAILS) becomes an admin; everyone else is a customer.
      .values({ ...values, id: crypto.randomUUID(), status: "invited", role: isListedAdmin(values.email) ? "admin" : "customer" })
      .returning()
    const token = await issueInviteToken(u.id)
    const link = appUrl(`/account-link/${token}`)
    let emailed = false
    if (sendInvite) {
      emailed = (await sendAuthEmail(await loadSettings(), u.email, u.name, link, "invite")).ok
    }
    return { ok: true as const, id: u.id, inviteLink: link, emailed }
  })

/** A link that lets the customer set a new password (first time or reset). Works for 14 days, once. */
export const createAccountLink = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), send: z.boolean() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    const [u] = await db().select().from(schema.users).where(eq(schema.users.id, data.id))
    if (!u) return { error: "Customer not found" }
    const token = await issueInviteToken(u.id)
    const link = appUrl(`/account-link/${token}`)
    const emailed = data.send ? (await sendAuthEmail(await loadSettings(), u.email, u.name, link, "invite")).ok : false
    return { ok: true as const, link, emailed }
  })

export const approveCustomer = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    await db().update(schema.users).set({ status: "active" }).where(eq(schema.users.id, data.id))
    return { ok: true as const }
  })

export const setCustomerPrice = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userId: z.string(),
      productIds: z.array(z.number().int()).min(1),
      // null clears the override so the product follows the customer's default.
      rule: z
        .union([
          z.object({ fixedPriceCents: z.number().int().min(0), percentOff: z.null() }),
          z.object({ fixedPriceCents: z.null(), percentOff: z.number().min(0).max(100) }),
        ])
        .nullable(),
    }),
  )
  .handler(async ({ data }) => {
    await requireAdmin()
    const d = db()
    for (const productId of data.productIds) {
      if (!data.rule) {
        await d
          .delete(schema.customerPrices)
          .where(and(eq(schema.customerPrices.userId, data.userId), eq(schema.customerPrices.productId, productId)))
      } else {
        await d
          .insert(schema.customerPrices)
          .values({ userId: data.userId, productId, ...data.rule, updatedAt: Date.now() })
          .onConflictDoUpdate({
            target: [schema.customerPrices.userId, schema.customerPrices.productId],
            set: { ...data.rule, updatedAt: Date.now() },
          })
      }
    }
    return { ok: true as const }
  })

export const saveTier = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.number().int().optional(), name: z.string().trim().min(1).max(100), percentOff: z.number().min(0).max(100) }))
  .handler(async ({ data }) => {
    await requireAdmin()
    const { id, ...values } = data
    if (id) await db().update(schema.tiers).set(values).where(eq(schema.tiers.id, id))
    else await db().insert(schema.tiers).values(values)
    return { ok: true as const }
  })

export const deleteTier = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    await db().update(schema.users).set({ tierId: null }).where(eq(schema.users.tierId, data.id))
    await db().delete(schema.tiers).where(eq(schema.tiers.id, data.id))
    return { ok: true as const }
  })

// ---------- Orders ----------

export const adminListOrders = createServerFn({ method: "GET" })
  .validator(z.object({ status: z.string().optional(), q: z.string().optional() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    const filters = []
    if (data.status && data.status !== "all") filters.push(eq(schema.orders.status, data.status as never))
    else filters.push(ne(schema.orders.status, "draft"))
    if (data.q?.trim()) {
      const q = `%${data.q.trim()}%`
      filters.push(
        or(like(schema.orders.orderNumber, q), like(schema.orders.customerName, q), like(schema.orders.customerEmail, q)),
      )
    }
    const d = db()
    const rows = await d
      .select({
        id: schema.orders.id,
        orderNumber: schema.orders.orderNumber,
        status: schema.orders.status,
        customerName: schema.orders.customerName,
        totalCents: schema.orders.totalCents,
        paymentMethod: schema.orders.paymentMethod,
        createdAt: schema.orders.createdAt,
        trackingUrl: schema.orders.trackingUrl,
      })
      .from(schema.orders)
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(schema.orders.createdAt))
      .limit(300)
    const counts = await d
      .select({ status: schema.orders.status, n: count() })
      .from(schema.orders)
      .groupBy(schema.orders.status)
    return { orders: rows, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number> }
  })

export const adminGetOrder = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    const d = db()
    const [order] = await d.select().from(schema.orders).where(eq(schema.orders.id, data.id))
    if (!order) throw new Error("Order not found")
    const [items, events, settings] = await Promise.all([
      d.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
      d.select().from(schema.orderEvents).where(eq(schema.orderEvents.orderId, order.id)).orderBy(asc(schema.orderEvents.createdAt)),
      loadSettings(),
    ])
    return { order, items, events, trackingProvider: settings.tracking.provider }
  })

const STATUS_LABEL: Record<string, string> = {
  awaiting_payment: "Marked awaiting payment",
  paid: "Payment received",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
}

export const setOrderStatus = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.number().int(),
      status: z.enum(schema.ORDER_STATUSES),
      notify: z.boolean(),
      paymentReference: z.string().trim().max(200).optional(),
    }),
  )
  .handler(async ({ data }) => {
    await requireAdmin()
    const d = db()
    const settings = await loadSettings()
    const [o] = await d.select().from(schema.orders).where(eq(schema.orders.id, data.id))
    if (!o) return { error: "Order not found" }
    if (o.status === "draft" || data.status === "draft") return { error: "Place the draft before changing its status." }
    if (o.status === data.status) return { ok: true as const }
    if (!canChangeStatus(o.status, data.status)) return { error: "That change isn't possible from the order's current status." }
    const now = Date.now()
    const patch: Partial<typeof schema.orders.$inferInsert> = { status: data.status }
    if (data.status === "paid" || data.status === "shipped" || data.status === "delivered") patch.paidAt = o.paidAt ?? now
    if (data.status === "awaiting_payment") patch.paidAt = null
    if (data.status === "shipped") patch.shippedAt = o.shippedAt ?? now
    if (data.status === "delivered") patch.deliveredAt = o.deliveredAt ?? now
    if (data.status === "cancelled") patch.cancelledAt = now
    if (data.status === "refunded") patch.refundCents = o.subtotalCents - o.discountCents
    if (data.paymentReference) patch.paymentReference = data.paymentReference

    // Only from the status we just read: a double tap or a second admin can't apply it twice
    // (which would also send the customer two emails and move stock twice).
    const [updated] = await d
      .update(schema.orders)
      .set(patch)
      .where(and(eq(schema.orders.id, o.id), eq(schema.orders.status, o.status)))
      .returning()
    if (!updated) return { error: "This order just changed. Refresh to see it." }

    // Put stock back when an order is cancelled, and take it again if un-cancelled.
    if (settings.inventory.track && (data.status === "cancelled" || o.status === "cancelled")) {
      const sign = data.status === "cancelled" ? 1 : -1
      const items = await d.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, o.id))
      for (const i of items) {
        if (!i.productId) continue
        await d
          .update(schema.products)
          .set({ stock: sql`${schema.products.stock} + ${sign * i.quantity}` })
          .where(and(eq(schema.products.id, i.productId), isNotNull(schema.products.stock)))
      }
    }

    await d.insert(schema.orderEvents).values({
      orderId: o.id,
      type: data.status,
      message: STATUS_LABEL[data.status] + (data.paymentReference ? ` (ref ${data.paymentReference})` : ""),
    })
    if (data.notify && (data.status === "paid" || data.status === "shipped" || data.status === "delivered" || data.status === "cancelled")) {
      await sendStatusEmail(settings, updated, data.status)
    }
    return { ok: true as const }
  })

export const setOrderTracking = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.number().int(),
      input: z.string().trim().max(500),
      carrier: z.enum(["usps", "ups", "fedex", "dhl", "other"]).optional(),
      markShipped: z.boolean(),
      notify: z.boolean(),
    }),
  )
  .handler(async ({ data }) => {
    await requireAdmin()
    const d = db()
    const settings = await loadSettings()
    const [o] = await d.select().from(schema.orders).where(eq(schema.orders.id, data.id))
    if (!o) return { error: "Order not found" }
    if (!data.input) {
      await d
        .update(schema.orders)
        .set({ trackingCarrier: null, trackingNumber: null, trackingUrl: null, trackingStatus: null, trackingEta: null })
        .where(eq(schema.orders.id, o.id))
      return { ok: true as const }
    }
    const parsed = parseTrackingInput(data.input)
    const carrier = data.carrier && data.carrier !== "other" ? data.carrier : parsed.carrier
    const finalUrl = /^https?:/i.test(data.input) ? data.input : trackingUrlFor(carrier, data.input)
    const now = Date.now()
    const patch: Partial<typeof schema.orders.$inferInsert> = {
      trackingCarrier: carrier,
      trackingNumber: parsed.number,
      trackingUrl: finalUrl,
      trackingStatus: null,
      trackingEta: null,
    }
    const shipping = data.markShipped && (o.status === "paid" || o.status === "awaiting_payment")
    if (shipping) {
      patch.status = "shipped"
      patch.shippedAt = now
      patch.paidAt = o.paidAt ?? now
    }
    const [updated] = await d.update(schema.orders).set(patch).where(eq(schema.orders.id, o.id)).returning()
    await d.insert(schema.orderEvents).values({
      orderId: o.id,
      type: shipping ? "shipped" : "tracking",
      message: shipping ? "Shipped with tracking" : "Tracking added",
    })
    let warning: string | null = null
    try {
      await refreshOrderTracking(settings, o.id)
    } catch (err) {
      warning = `Saved, but live status failed: ${err instanceof Error ? err.message : String(err)}`
    }
    if (shipping && data.notify) await sendStatusEmail(settings, updated, "shipped")
    return { ok: true as const, warning }
  })

export const refreshTracking = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    const settings = await loadSettings()
    if (settings.tracking.provider === "none") return { error: "Turn on a tracking service in Settings to get live status." }
    try {
      const result = await refreshOrderTracking(settings, data.id)
      if (result?.becameDelivered) {
        const [o] = await db().select().from(schema.orders).where(eq(schema.orders.id, data.id))
        await sendStatusEmail(settings, o, "delivered")
      }
      return { ok: true as const }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  })

export const updateOrderMoney = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.number().int(),
      shippingCostCents: z.number().int().min(0),
      refundCents: z.number().int().min(0),
      adminNote: z.string().trim().max(4000).nullable(),
      trackingStatus: z.string().trim().max(200).nullable(),
      trackingEta: z.number().int().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    await requireAdmin()
    const { id, ...patch } = data
    await db().update(schema.orders).set(patch).where(eq(schema.orders.id, id))
    return { ok: true as const }
  })

export const exportOrders = createServerFn({ method: "GET" })
  .validator(z.object({ range: z.enum(RANGE_KEYS) }))
  .handler(async ({ data }) => {
    await requireAdmin()
    const { from, to } = rangeBounds(data.range, (await loadSettings()).timezone)
    return db()
      .select()
      .from(schema.orders)
      .where(and(gte(schema.orders.createdAt, from), lte(schema.orders.createdAt, to)))
      .orderBy(desc(schema.orders.createdAt))
  })

// ---------- Discount codes ----------

export const adminListDiscounts = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin()
  const d = db()
  const codes = await d.select().from(schema.discountCodes).orderBy(desc(schema.discountCodes.createdAt))
  const usage = await d
    .select({
      code: schema.orders.discountCode,
      uses: count(),
      discountCents: sum(schema.orders.discountCents).mapWith(Number),
      salesCents: sum(schema.orders.totalCents).mapWith(Number),
    })
    .from(schema.orders)
    .where(and(isNotNull(schema.orders.discountCode), ne(schema.orders.status, "cancelled"), ne(schema.orders.status, "draft")))
    .groupBy(schema.orders.discountCode)
  const byCode = new Map(usage.map((u) => [u.code, u]))
  const [products, customers] = await Promise.all([
    d.select({ id: schema.products.id, name: schema.products.name, strength: schema.products.strength }).from(schema.products).orderBy(asc(schema.products.name)),
    d.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(eq(schema.users.role, "customer")).orderBy(asc(schema.users.name)),
  ])
  return {
    codes: codes.map((c) => ({
      ...c,
      uses: byCode.get(c.code)?.uses ?? 0,
      discountGivenCents: byCode.get(c.code)?.discountCents ?? 0,
      salesCents: byCode.get(c.code)?.salesCents ?? 0,
    })),
    products,
    customers,
  }
})

export const saveDiscount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.number().int().optional(),
      code: z
        .string()
        .trim()
        .min(2, "Codes need at least 2 characters")
        .max(40)
        .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, dashes or underscores")
        .transform((s) => s.toUpperCase()),
      description: z.string().trim().max(500).nullable(),
      type: z.enum(["percent", "fixed", "free_shipping"]),
      value: z.number().min(0),
      minSubtotalCents: z.number().int().min(0).nullable(),
      startsAt: z.number().int().nullable(),
      expiresAt: z.number().int().nullable(),
      maxUses: z.number().int().min(1).nullable(),
      maxUsesPerCustomer: z.number().int().min(1).nullable(),
      stackable: z.boolean(),
      productIds: z.array(z.number().int()),
      customerIds: z.array(z.string()),
      active: z.boolean(),
    }),
  )
  .handler(async ({ data }) => {
    await requireAdmin()
    if (data.type === "percent" && data.value > 100) return { error: "Percent can't be more than 100." }
    const d = db()
    const { id, ...values } = data
    const [clash] = await d.select().from(schema.discountCodes).where(eq(schema.discountCodes.code, values.code))
    if (clash && clash.id !== id) return { error: "That code already exists." }
    if (id) await d.update(schema.discountCodes).set(values).where(eq(schema.discountCodes.id, id))
    else await d.insert(schema.discountCodes).values(values)
    return { ok: true as const }
  })

export const deleteDiscount = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    await requireAdmin()
    await db().delete(schema.discountCodes).where(eq(schema.discountCodes.id, data.id))
    return { ok: true as const }
  })

// ---------- Settings ----------

export const adminGetSettings = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin()
  return loadSettings()
})

export const adminSaveSettings = createServerFn({ method: "POST" })
  .validator((input: unknown) => input as StoreSettings)
  .handler(async ({ data }) => {
    await requireAdmin()
    // Only keep known keys so a bad payload can't write junk.
    const clean = Object.fromEntries(
      Object.keys(DEFAULT_SETTINGS).map((k) => [k, (data as unknown as Record<string, unknown>)[k]]),
    ) as unknown as StoreSettings
    await saveSettings(clean)
    return { ok: true as const }
  })
