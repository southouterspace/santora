// Pure pricing logic shared by the cart preview and the server that places orders.
// The server always recomputes; the browser only shows a preview.

import type { CustomerPrice, DiscountCode } from "~/server/schema"
import type { StoreSettings } from "./settings"

export type PriceRule = Pick<CustomerPrice, "fixedPriceCents" | "percentOff">

export interface CustomerPricing {
  /** Customer-level percent off list. Wins over the tier when set. */
  percentOff: number | null
  /** Percent off from the customer's tier, if any. */
  tierPercentOff: number | null
  /** Per-product overrides keyed by product id. */
  overrides: Record<number, PriceRule>
}

export type PriceSource = "list" | "tier" | "customer" | "product_percent" | "product_fixed"

export interface ResolvedPrice {
  listPriceCents: number
  unitPriceCents: number
  source: PriceSource
}

const clampPercent = (p: number) => Math.min(100, Math.max(0, p))

export function applyPercent(cents: number, percentOff: number): number {
  return Math.round(cents * (1 - clampPercent(percentOff) / 100))
}

/**
 * Resolve what a customer pays for one unit. Most specific rule wins:
 * product fixed price > product percent > customer percent > tier percent > list price.
 * Percent rules always follow the live list price, so a list price change flows through.
 */
export function resolvePrice(
  productId: number,
  listPriceCents: number,
  pricing: CustomerPricing | null,
): ResolvedPrice {
  if (!pricing) return { listPriceCents, unitPriceCents: listPriceCents, source: "list" }
  const rule = pricing.overrides[productId]
  if (rule?.fixedPriceCents != null) {
    return { listPriceCents, unitPriceCents: Math.max(0, rule.fixedPriceCents), source: "product_fixed" }
  }
  if (rule?.percentOff != null) {
    return { listPriceCents, unitPriceCents: applyPercent(listPriceCents, rule.percentOff), source: "product_percent" }
  }
  if (pricing.percentOff != null && pricing.percentOff > 0) {
    return { listPriceCents, unitPriceCents: applyPercent(listPriceCents, pricing.percentOff), source: "customer" }
  }
  if (pricing.tierPercentOff != null && pricing.tierPercentOff > 0) {
    return { listPriceCents, unitPriceCents: applyPercent(listPriceCents, pricing.tierPercentOff), source: "tier" }
  }
  return { listPriceCents, unitPriceCents: listPriceCents, source: "list" }
}

export interface QuoteLine {
  productId: number
  name: string
  strength: string
  quantity: number
  listPriceCents: number
  unitPriceCents: number
  unitCostCents: number | null
}

/** The parts of a discount code that affect the price. Dates, limits and customers are checked before this. */
export type DiscountRule = Pick<
  DiscountCode,
  "code" | "type" | "value" | "stackable" | "productIds" | "minSubtotalCents"
>

export interface QuotedLine extends QuoteLine {
  lineListCents: number
  lineSubtotalCents: number
  discountCents: number
}

export interface Quote {
  lines: QuotedLine[]
  itemCount: number
  listSubtotalCents: number
  subtotalCents: number
  discountCents: number
  discountCode: string | null
  /** Why a code gave nothing, for showing to the customer. */
  discountNote: string | null
  shippingCents: number
  taxCents: number
  totalCents: number
  costCents: number
}

export function shippingFor(
  subtotalAfterDiscountCents: number,
  shipping: StoreSettings["shipping"],
  freeShipping: boolean,
): number {
  if (freeShipping) return 0
  switch (shipping.mode) {
    case "flat":
      return shipping.flatCents
    case "free_over":
      return subtotalAfterDiscountCents >= shipping.freeOverCents ? 0 : shipping.flatCents
    default:
      return 0
  }
}

/** Split an amount across lines in proportion to weights, so the parts add up exactly. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum <= 0 || total <= 0) return weights.map(() => 0)
  const raw = weights.map((w) => (total * w) / sum)
  const out = raw.map(Math.floor)
  let remainder = total - out.reduce((a, b) => a + b, 0)
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac)
  for (const { i } of order) {
    if (remainder <= 0) break
    if (weights[i] > 0) {
      out[i] += 1
      remainder -= 1
    }
  }
  return out
}

export function quoteCart(
  lines: QuoteLine[],
  discount: DiscountRule | null,
  settings: Pick<StoreSettings, "shipping" | "tax">,
): Quote {
  const items = lines.filter((l) => l.quantity > 0)
  const listSubtotalCents = items.reduce((s, l) => s + l.listPriceCents * l.quantity, 0)
  const subtotalCents = items.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0)
  const costCents = items.reduce((s, l) => s + (l.unitCostCents ?? 0) * l.quantity, 0)

  let discountCents = 0
  let freeShipping = false
  let discountNote: string | null = null
  let lineDiscounts = items.map(() => 0)

  if (discount) {
    const eligible = items.map((l) =>
      discount.productIds.length === 0 || discount.productIds.includes(l.productId),
    )
    const eligibleCustomer = items.reduce(
      (s, l, i) => s + (eligible[i] ? l.unitPriceCents * l.quantity : 0),
      0,
    )
    const eligibleList = items.reduce(
      (s, l, i) => s + (eligible[i] ? l.listPriceCents * l.quantity : 0),
      0,
    )

    if (discount.minSubtotalCents && subtotalCents < discount.minSubtotalCents) {
      discountNote = "minimum"
    } else if (eligibleCustomer === 0) {
      discountNote = "no_eligible_items"
    } else if (discount.type === "free_shipping") {
      freeShipping = true
    } else {
      const base = discount.stackable ? eligibleCustomer : eligibleList
      const off =
        discount.type === "percent"
          ? Math.round((base * Math.min(100, Math.max(0, discount.value))) / 100)
          : Math.min(base, Math.round(discount.value))
      if (discount.stackable) {
        discountCents = off
      } else {
        // Code is worked out from list prices. The customer pays whichever is lower:
        // their special prices, or list prices minus the code.
        discountCents = Math.max(0, eligibleCustomer - (eligibleList - off))
        if (discountCents === 0) discountNote = "better_price"
      }
      discountCents = Math.min(discountCents, eligibleCustomer)
      lineDiscounts = allocate(
        discountCents,
        items.map((l, i) => (eligible[i] ? l.unitPriceCents * l.quantity : 0)),
      )
    }
  }

  const afterDiscount = subtotalCents - discountCents
  const shippingCents = items.length ? shippingFor(afterDiscount, settings.shipping, freeShipping) : 0
  const taxCents = Math.round((afterDiscount * Math.max(0, settings.tax.ratePercent)) / 100)

  return {
    lines: items.map((l, i) => ({
      ...l,
      lineListCents: l.listPriceCents * l.quantity,
      lineSubtotalCents: l.unitPriceCents * l.quantity,
      discountCents: lineDiscounts[i],
    })),
    itemCount: items.reduce((s, l) => s + l.quantity, 0),
    listSubtotalCents,
    subtotalCents,
    discountCents,
    discountCode: discount && !discountNote ? discount.code : null,
    discountNote,
    shippingCents,
    taxCents,
    totalCents: afterDiscount + shippingCents + taxCents,
    costCents,
  }
}

export const DISCOUNT_NOTES: Record<string, string> = {
  minimum: "Your order doesn't meet this code's minimum yet.",
  no_eligible_items: "This code doesn't apply to anything in your cart.",
  better_price: "Your special pricing is already lower than this code, so we kept it.",
}
