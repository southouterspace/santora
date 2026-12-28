import type { Order } from "~/server/schema"
import { zonedMidnight, zonedParts } from "./dates"
// Profit math for the admin dashboard. Kept pure so it is easy to test.

export const BUCKETS = ["day", "month", "year"] as const
export type Bucket = (typeof BUCKETS)[number]

export interface ProfitOrder
  extends Pick<
    Order,
    | "id"
    | "orderNumber"
    | "userId"
    | "customerName"
    | "subtotalCents"
    | "discountCents"
    | "shippingCents"
    | "taxCents"
    | "costCents"
    | "shippingCostCents"
    | "refundCents"
  > {
  /** Only paid orders count toward profit. */
  paidAt: NonNullable<Order["paidAt"]>
  missingCost: boolean
}

export interface ProfitTotals {
  orders: number
  grossSalesCents: number // customer-price subtotal before codes
  discountCents: number
  refundCents: number
  netSalesCents: number // product sales after codes and refunds
  shippingChargedCents: number
  revenueCents: number // net sales + shipping charged (tax excluded, it is passed through)
  productCostCents: number
  shippingCostCents: number
  profitCents: number
  marginPercent: number
  averageOrderCents: number
  taxCollectedCents: number
  ordersMissingCost: number
}

export function orderProfit(o: ProfitOrder) {
  const netSales = o.subtotalCents - o.discountCents - o.refundCents
  const revenue = netSales + o.shippingCents
  const profit = revenue - o.costCents - o.shippingCostCents
  return { netSales, revenue, profit }
}

export function totals(orders: ProfitOrder[]): ProfitTotals {
  const t: ProfitTotals = {
    orders: orders.length,
    grossSalesCents: 0,
    discountCents: 0,
    refundCents: 0,
    netSalesCents: 0,
    shippingChargedCents: 0,
    revenueCents: 0,
    productCostCents: 0,
    shippingCostCents: 0,
    profitCents: 0,
    marginPercent: 0,
    averageOrderCents: 0,
    taxCollectedCents: 0,
    ordersMissingCost: 0,
  }
  for (const o of orders) {
    const p = orderProfit(o)
    t.grossSalesCents += o.subtotalCents
    t.discountCents += o.discountCents
    t.refundCents += o.refundCents
    t.netSalesCents += p.netSales
    t.shippingChargedCents += o.shippingCents
    t.revenueCents += p.revenue
    t.productCostCents += o.costCents
    t.shippingCostCents += o.shippingCostCents
    t.profitCents += p.profit
    t.taxCollectedCents += o.taxCents
    if (o.missingCost) t.ordersMissingCost += 1
  }
  t.marginPercent = t.revenueCents > 0 ? (t.profitCents / t.revenueCents) * 100 : 0
  t.averageOrderCents = t.orders ? Math.round(t.revenueCents / t.orders) : 0
  return t
}

/** Key a timestamp into its day/month/year in the store's time zone. */
export function bucketKey(ts: number, bucket: Bucket, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ts))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
  if (bucket === "year") return get("year")
  if (bucket === "month") return `${get("year")}-${get("month")}`
  return `${get("year")}-${get("month")}-${get("day")}`
}

export function bucketLabel(key: string, bucket: Bucket): string {
  if (bucket === "year") return key
  const [y, m, d] = key.split("-").map(Number)
  const date = new Date(Date.UTC(y, m - 1, d ?? 1, 12))
  return bucket === "month"
    ? date.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
}

export interface BucketRow extends ProfitTotals {
  key: string
  label: string
}

export function groupByBucket(orders: ProfitOrder[], bucket: Bucket, timeZone: string): BucketRow[] {
  const groups = new Map<string, ProfitOrder[]>()
  for (const o of orders) {
    const key = bucketKey(o.paidAt, bucket, timeZone)
    const list = groups.get(key) ?? []
    list.push(o)
    groups.set(key, list)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, list]) => ({ key, label: bucketLabel(key, bucket), ...totals(list) }))
}

export function toCsv(rows: Array<Record<string, string | number | null>>): string {
  if (!rows.length) return ""
  const headers = Object.keys(rows[0])
  const esc = (v: string | number | null) => {
    const s = v === null ? "" : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n")
}

export const RANGES = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  month: "This month",
  lastMonth: "Last month",
  year: "This year",
  lastYear: "Last year",
  all: "All time",
} as const
export type RangeKey = keyof typeof RANGES
export const RANGE_KEYS = Object.keys(RANGES) as [RangeKey, ...RangeKey[]]

/** Start and end of a dashboard period, in the store's time zone (not the server's or the browser's). */
export function rangeBounds(key: RangeKey, timeZone: string, now = Date.now()): { from: number; to: number } {
  const { y, m, d } = zonedParts(now, timeZone)
  const day = (dd: number) => zonedMidnight(y, m, dd, timeZone)
  const end = now + 60_000
  switch (key) {
    case "today":
      return { from: day(d), to: end }
    case "7d":
      return { from: day(d - 6), to: end }
    case "30d":
      return { from: day(d - 29), to: end }
    case "month":
      return { from: zonedMidnight(y, m, 1, timeZone), to: end }
    case "lastMonth":
      return { from: zonedMidnight(y, m - 1, 1, timeZone), to: zonedMidnight(y, m, 1, timeZone) - 1 }
    case "year":
      return { from: zonedMidnight(y, 1, 1, timeZone), to: end }
    case "lastYear":
      return { from: zonedMidnight(y - 1, 1, 1, timeZone), to: zonedMidnight(y, 1, 1, timeZone) - 1 }
    default:
      return { from: 0, to: end }
  }
}
