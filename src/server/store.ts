import { and, count, eq, inArray, ne } from "drizzle-orm"
import type { CartItem } from "~/lib/cart-cookie"
import {
  quoteCart,
  resolvePrice,
  type CustomerPricing,
  type DiscountRule,
  type Quote,
  type QuoteLine,
} from "~/lib/pricing"
import type { StoreSettings } from "~/lib/settings"
import { db, schema } from "./db"

export async function loadPricing(userId: string): Promise<CustomerPricing> {
  const d = db()
  // Both reads at once. (Not d.batch: it maps joined columns by name, and users/tiers both have percent_off.)
  const [[row], overrides] = await Promise.all([
    d
      .select({ percentOff: schema.users.percentOff, tierPercentOff: schema.tiers.percentOff })
      .from(schema.users)
      .leftJoin(schema.tiers, eq(schema.tiers.id, schema.users.tierId))
      .where(eq(schema.users.id, userId)),
    d.select().from(schema.customerPrices).where(eq(schema.customerPrices.userId, userId)),
  ])
  return {
    percentOff: row?.percentOff ?? null,
    tierPercentOff: row?.tierPercentOff ?? null,
    overrides: Object.fromEntries(
      overrides.map((o) => [o.productId, { fixedPriceCents: o.fixedPriceCents, percentOff: o.percentOff }]),
    ),
  }
}

export function isSoldOut(settings: StoreSettings, stock: number | null) {
  return settings.inventory.track && stock !== null && stock <= 0
}

export type DiscountCheck =
  | { ok: true; rule: DiscountRule; id: number }
  | { ok: false; message: string }

export async function checkDiscount(rawCode: string, userId: string): Promise<DiscountCheck> {
  const code = rawCode.trim().toUpperCase()
  if (!code) return { ok: false, message: "Enter a code." }
  const d = db()
  const [dc] = await d.select().from(schema.discountCodes).where(eq(schema.discountCodes.code, code))
  const now = Date.now()
  if (!dc || !dc.active) return { ok: false, message: "That code isn't valid." }
  if (dc.startsAt && dc.startsAt > now) return { ok: false, message: "That code isn't active yet." }
  if (dc.expiresAt && dc.expiresAt < now) return { ok: false, message: "That code has expired." }
  if (dc.customerIds.length && !dc.customerIds.includes(userId)) {
    return { ok: false, message: "That code isn't valid for your account." }
  }
  const live = and(
    eq(schema.orders.discountCode, code),
    ne(schema.orders.status, "cancelled"),
    ne(schema.orders.status, "draft"),
  )
  if (dc.maxUses != null) {
    const [{ n }] = await d.select({ n: count() }).from(schema.orders).where(live)
    if (n >= dc.maxUses) return { ok: false, message: "That code has been used up." }
  }
  if (dc.maxUsesPerCustomer != null) {
    const [{ n }] = await d
      .select({ n: count() })
      .from(schema.orders)
      .where(and(live, eq(schema.orders.userId, userId)))
    if (n >= dc.maxUsesPerCustomer) return { ok: false, message: "You've already used this code." }
  }
  return {
    ok: true,
    id: dc.id,
    rule: {
      code: dc.code,
      type: dc.type,
      value: dc.value,
      stackable: dc.stackable,
      productIds: dc.productIds,
      minSubtotalCents: dc.minSubtotalCents,
    },
  }
}

export interface CartInput {
  items: CartItem[]
  code?: string | null
}

export interface BuiltQuote {
  quote: Quote
  codeMessage: string | null
  problems: string[]
}

/** Price a cart on the server from live data. Used for both the preview and placing the order. */
export async function buildQuote(
  settings: StoreSettings,
  userId: string,
  input: CartInput,
): Promise<BuiltQuote> {
  const ids = [...new Set(input.items.filter((i) => i.quantity > 0).map((i) => i.productId))]
  const problems: string[] = []
  const [products, pricing, check] = await Promise.all([
    ids.length ? db().select().from(schema.products).where(inArray(schema.products.id, ids)) : [],
    loadPricing(userId),
    input.code?.trim() ? checkDiscount(input.code, userId) : null,
  ])
  const byId = new Map(products.map((p) => [p.id, p]))

  const lines: QuoteLine[] = []
  for (const item of input.items) {
    if (item.quantity <= 0) continue
    const p = byId.get(item.productId)
    if (!p || !p.active) {
      problems.push("An item in your cart is no longer available and was removed.")
      continue
    }
    let qty = Math.min(999, Math.floor(item.quantity))
    if (settings.inventory.track && p.stock !== null && qty > p.stock) {
      problems.push(
        p.stock <= 0
          ? `${p.name} ${p.strength} is sold out.`
          : `Only ${p.stock} of ${p.name} ${p.strength} left.`,
      )
      qty = Math.max(0, p.stock)
      if (!qty) continue
    }
    const price = resolvePrice(p.id, p.listPriceCents, pricing)
    lines.push({
      productId: p.id,
      name: p.name,
      strength: p.strength,
      quantity: qty,
      listPriceCents: price.listPriceCents,
      unitPriceCents: price.unitPriceCents,
      unitCostCents: p.costCents,
    })
  }

  let rule: DiscountRule | null = null
  let codeMessage: string | null = null
  if (check) {
    if (check.ok) rule = check.rule
    else codeMessage = check.message
  }
  const quote = quoteCart(lines, rule, settings)
  return { quote, codeMessage, problems }
}
