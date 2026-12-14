// Profit math for the admin dashboard. Kept pure so it is easy to test.

export type Bucket = "day" | "month" | "year"

export interface ProfitOrder {
  id: number
  orderNumber: string
  userId: string
  customerName: string
  paidAt: number
  subtotalCents: number
  discountCents: number
  shippingCents: number
  taxCents: number
  costCents: number
  shippingCostCents: number
  refundCents: number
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
