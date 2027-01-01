import { describe, expect, it } from "vitest"
import { canonicalRedirect } from "../src/lib/canonical"
import { normalizeEmail, parseFrom } from "../src/lib/email"
import { parseFlags } from "../src/lib/flags"
import { formatMoney, parseMoney } from "../src/lib/money"
import { allocate, quoteCart, resolvePrice, type QuoteLine } from "../src/lib/pricing"
import { bucketKey, orderProfit, totals, type ProfitOrder } from "../src/lib/profit"
import { bottleKind, bottleName, defaultOptionLabel, groupVariants } from "../src/lib/variants"
import { detectCarrier, parseTrackingInput } from "../src/lib/tracking"

const settings = {
  shipping: { mode: "none", flatCents: 1500, freeOverCents: 20000, collectAddress: true },
  tax: { ratePercent: 0 },
} as Parameters<typeof quoteCart>[2]

const line = (over: Partial<QuoteLine> = {}): QuoteLine => ({
  productId: 1,
  name: "BPC-157",
  strength: "10mg",
  quantity: 1,
  listPriceCents: 3500,
  unitPriceCents: 3500,
  unitCostCents: 1000,
  ...over,
})

describe("resolvePrice", () => {
  const pricing = { percentOff: 10, tierPercentOff: 5, overrides: { 2: { fixedPriceCents: 2000, percentOff: null }, 3: { fixedPriceCents: null, percentOff: 50 } } }
  it("uses list price with no pricing", () => expect(resolvePrice(1, 3500, null).unitPriceCents).toBe(3500))
  it("product fixed price wins", () => expect(resolvePrice(2, 3500, pricing)).toMatchObject({ unitPriceCents: 2000, source: "product_fixed" }))
  it("product percent beats customer percent", () => expect(resolvePrice(3, 3500, pricing).unitPriceCents).toBe(1750))
  it("customer percent beats tier", () => expect(resolvePrice(1, 3500, pricing)).toMatchObject({ unitPriceCents: 3150, source: "customer" }))
  it("tier applies when customer has none", () =>
    expect(resolvePrice(1, 3500, { ...pricing, percentOff: null }).unitPriceCents).toBe(3325))
})

describe("quoteCart", () => {
  it("totals quantities", () => {
    const q = quoteCart([line({ quantity: 2 }), line({ productId: 2, quantity: 0 })], null, settings)
    expect(q.itemCount).toBe(2)
    expect(q.totalCents).toBe(7000)
    expect(q.costCents).toBe(2000)
  })
  it("stackable fixed code comes off the customer's price", () => {
    const q = quoteCart([line({ unitPriceCents: 3150, quantity: 2 })], { code: "W5", type: "fixed", value: 500, stackable: true, productIds: [], minSubtotalCents: null }, settings)
    expect(q.discountCents).toBe(500)
    expect(q.totalCents).toBe(5800)
  })
  it("non-stackable code gives the better of special price or list minus code", () => {
    const code = { code: "P20", type: "percent" as const, value: 20, stackable: false, productIds: [], minSubtotalCents: null }
    // Special price 10% off, code 20% off list: customer pays list - 20%.
    expect(quoteCart([line({ unitPriceCents: 3150 })], code, settings).totalCents).toBe(2800)
    // Special price 30% off already beats the code: nothing more comes off.
    const q = quoteCart([line({ unitPriceCents: 2450 })], code, settings)
    expect(q.totalCents).toBe(2450)
    expect(q.discountNote).toBe("better_price")
  })
  it("respects minimum order", () => {
    const q = quoteCart([line()], { code: "BIG", type: "fixed", value: 500, stackable: true, productIds: [], minSubtotalCents: 10000 }, settings)
    expect(q.discountCents).toBe(0)
    expect(q.discountNote).toBe("minimum")
  })
  it("free shipping code and free-over threshold", () => {
    const flat = { ...settings, shipping: { ...settings.shipping, mode: "free_over" } } as typeof settings
    expect(quoteCart([line()], null, flat).shippingCents).toBe(1500)
    expect(quoteCart([line({ quantity: 6 })], null, flat).shippingCents).toBe(0)
    expect(quoteCart([line()], { code: "SHIP", type: "free_shipping", value: 0, stackable: true, productIds: [], minSubtotalCents: null }, flat).shippingCents).toBe(0)
  })
  it("allocate splits exactly", () => {
    const parts = allocate(100, [1, 1, 1])
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100)
  })
})

describe("profit", () => {
  const o: ProfitOrder = {
    id: 1, orderNumber: "S-1001", userId: "u", customerName: "C", paidAt: Date.UTC(2026, 11, 14, 3),
    subtotalCents: 13050, discountCents: 500, shippingCents: 0, taxCents: 0, costCents: 4500, shippingCostCents: 0, refundCents: 0, missingCost: false,
  }
  it("matches the smoke-test order", () => expect(orderProfit(o).profit).toBe(8050))
  it("totals margin", () => expect(totals([o]).marginPercent).toBeCloseTo(64.14, 1))
  it("buckets by store time zone", () => {
    // 03:00 UTC on Dec 14 is still Dec 13 in Chicago.
    expect(bucketKey(o.paidAt, "day", "America/Chicago")).toBe("2026-12-13")
    expect(bucketKey(o.paidAt, "month", "America/Chicago")).toBe("2026-12")
  })
})

describe("tracking", () => {
  it("detects carriers", () => {
    expect(detectCarrier("1Z999AA10123456784")).toBe("ups")
    expect(detectCarrier("9400111899223856925171")).toBe("usps")
    expect(detectCarrier("123456789012")).toBe("fedex")
  })
  it("parses pasted links", () => {
    expect(parseTrackingInput("https://www.ups.com/track?tracknum=1Z999AA10123456784")).toMatchObject({ carrier: "ups", number: "1Z999AA10123456784" })
  })
})

describe("flags and money", () => {
  it("parses flags with defaults and overrides", () => {
    const f = parseFlags("storefront,-passkeys,bogus")
    expect(f.storefront).toBe(true)
    expect(f.passkeys).toBe(false)
    expect(parseFlags("").storefront).toBe(false)
  })
  it("money round trips", () => {
    expect(parseMoney("$1,234.50")).toBe(123450)
    expect(formatMoney(123450)).toBe("$1,234.50")
  })
})

describe("product options", () => {
  const row = (name: string, strength: string, optionLabel: string | null = null) => ({ name, strength, category: "C", description: null, optionLabel })
  it("groups rows by name in first-seen order", () => {
    const g = groupVariants([row("Tirzepatide", "10mg"), row("BPC-157", "10mg"), row("tirzepatide ", "20mg")])
    expect(g.map((x) => [x.name, x.variants.length])).toEqual([["Tirzepatide", 2], ["BPC-157", 1]])
  })
  it("labels ml options Size and others Strength, unless set", () => {
    expect(defaultOptionLabel(["30ml", "10ml"])).toBe("Size")
    expect(defaultOptionLabel(["10mg", "20mg"])).toBe("Strength")
    expect(groupVariants([row("X", "1", "Pack"), row("X", "2")])[0].optionLabel).toBe("Pack")
  })
})

describe("normalizeEmail", () => {
  it("treats Gmail dots, +tags and case as the same inbox", () => {
    expect(normalizeEmail(" Justin.Alvarado@Gmail.com ")).toBe("justinalvarado@gmail.com")
    expect(normalizeEmail("justinalvarado+shop@googlemail.com")).toBe("justinalvarado@gmail.com")
  })
  it("leaves other domains' dots alone", () => {
    expect(normalizeEmail("Jo.Ey@Example.com")).toBe("jo.ey@example.com")
  })
})

import { formatDate, fromDateInput, toDateInput, zonedMidnight } from "../src/lib/dates"
import { rangeBounds } from "../src/lib/profit"

describe("store time zone dates", () => {
  const tz = "America/Chicago"
  it("finds local midnight, including across DST", () => {
    expect(new Date(zonedMidnight(2026, 12, 14, tz)).toISOString()).toBe("2026-12-14T06:00:00.000Z")
    expect(new Date(zonedMidnight(2026, 7, 4, tz)).toISOString()).toBe("2026-07-04T05:00:00.000Z")
    expect(new Date(zonedMidnight(2026, 3, 8, tz)).toISOString()).toBe("2026-03-08T06:00:00.000Z") // DST starts that day
  })
  it("round-trips date inputs without shifting a day", () => {
    const end = fromDateInput("2026-12-20", tz, true)!
    expect(toDateInput(end, tz)).toBe("2026-12-20")
    expect(toDateInput(fromDateInput("2026-12-20", tz), tz)).toBe("2026-12-20")
  })
  it("formats in the store zone, not the machine's", () => {
    expect(formatDate(Date.parse("2026-12-15T02:39:00Z"), tz, "dateTime")).toBe("Dec 14, 2026, 8:39 PM")
  })
  it("computes dashboard periods in the store zone", () => {
    const now = Date.parse("2026-12-15T02:39:00Z") // Dec 14, 8:39 PM in Chicago
    expect(new Date(rangeBounds("today", tz, now).from).toISOString()).toBe("2026-12-14T06:00:00.000Z")
    expect(new Date(rangeBounds("month", tz, now).from).toISOString()).toBe("2026-12-01T06:00:00.000Z")
    const last = rangeBounds("lastMonth", tz, now)
    expect(new Date(last.from).toISOString()).toBe("2026-11-01T05:00:00.000Z")
    expect(new Date(last.to + 1).toISOString()).toBe("2026-12-01T06:00:00.000Z")
    expect(new Date(rangeBounds("lastYear", tz, now).from).toISOString()).toBe("2025-01-01T06:00:00.000Z")
  })
})

import { canChangeStatus } from "../src/lib/order-status"

describe("order status changes", () => {
  it("allows the admin page's actions and blocks the rest", () => {
    expect(canChangeStatus("awaiting_payment", "paid")).toBe(true)
    expect(canChangeStatus("shipped", "delivered")).toBe(true)
    expect(canChangeStatus("cancelled", "awaiting_payment")).toBe(true)
    expect(canChangeStatus("cancelled", "shipped")).toBe(false)
    expect(canChangeStatus("refunded", "paid")).toBe(false)
    expect(canChangeStatus("draft", "paid")).toBe(false)
  })
})

describe("site copy", async () => {
  const { resolveCopy, fillCopy, DEFAULT_COPY } = await import("../src/lib/copy")
  const { mergeSettings } = await import("../src/lib/settings")
  it("falls back to defaults for blank or missing text", () => {
    const c = resolveCopy({ "status.paid": "Payment in", "status.shipped": "  ", bogus: "x" })
    expect(c["status.paid"]).toBe("Payment in")
    expect(c["status.shipped"]).toBe(DEFAULT_COPY["status.shipped"])
    expect((c as Record<string, string>).bogus).toBeUndefined()
    expect(mergeSettings({}).copy).toEqual(DEFAULT_COPY)
  })
  it("fills placeholders and keeps unknown ones", () => {
    expect(fillCopy("Order {orderNumber}: {total} {nope}", { orderNumber: "S-1", total: "$5.00" })).toBe("Order S-1: $5.00 {nope}")
  })
})

describe("product bottles", () => {
  it("picks the picture from the name and options", () => {
    expect(bottleKind("Tirzepatide", ["10mg", "20mg"])).toBe("small")
    expect(bottleKind("Super Human Blend (SHB)", ["865mg/ml"])).toBe("large")
    expect(bottleKind("Bacteriostatic water", ["30ml", "10ml"])).toBe("large")
    expect(bottleKind("Acetic acid water (GA/AA)", ["3ml"])).toBe("small")
    expect(bottleKind("Metal auto-injector with 2 tanks", [""])).toBe("pen")
  })
  it("prints the name without sales notes but keeps acronyms", () => {
    expect(bottleName("HGH (bulk available)")).toBe("HGH")
    expect(bottleName("Super Human Blend (SHB)")).toBe("Super Human Blend (SHB)")
    expect(bottleName("BPC + TB (Wolverine)")).toBe("BPC + TB (Wolverine)")
  })
})

describe("site address and email sender", () => {
  const app = "https://santorahealth.com"
  it("sends www and the old address to the main one, keeping the page", () => {
    expect(canonicalRedirect("https://www.santorahealth.com/orders/S-1?a=b", app)).toBe(`${app}/orders/S-1?a=b`)
    expect(canonicalRedirect("https://santora.southouterspace.workers.dev/", app)).toBe(`${app}/`)
  })
  it("leaves the main address, local development and preview builds alone", () => {
    expect(canonicalRedirect(`${app}/login`, app)).toBeNull()
    expect(canonicalRedirect("http://localhost:3000/", "http://localhost:3000")).toBeNull()
    expect(canonicalRedirect("https://abc123-santora.southouterspace.workers.dev/", app)).toBeNull()
  })
  it("splits the sender name from the address", () => {
    expect(parseFrom("Santora Health <orders@santorahealth.com>")).toEqual({ name: "Santora Health", email: "orders@santorahealth.com" })
    expect(parseFrom("orders@santorahealth.com")).toBe("orders@santorahealth.com")
  })
})
