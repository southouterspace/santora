import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { z } from "zod"
import { DownloadIcon } from "lucide-react"
import { buttonVariants } from "~/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "~/components/ui/dropdown-menu"
import { Alert, PageHeader, Segmented, SelectField, Stat, cx } from "~/components/ui"
import { downloadText } from "~/lib/download"
import { formatMoney, formatPercent } from "~/lib/money"
import { toCsv, type Bucket } from "~/lib/profit"
import { exportOrders, getDashboard } from "~/server/fns/admin"

const RANGES = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  month: "This month",
  lastMonth: "Last month",
  year: "This year",
  lastYear: "Last year",
  all: "All time",
} as const
type RangeKey = keyof typeof RANGES

function rangeBounds(key: RangeKey): { from: number; to: number } {
  const now = new Date()
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const end = Date.now() + 60_000
  switch (key) {
    case "today":
      return { from: start(now), to: end }
    case "7d":
      return { from: start(now) - 6 * 86_400_000, to: end }
    case "30d":
      return { from: start(now) - 29 * 86_400_000, to: end }
    case "month":
      return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: end }
    case "lastMonth":
      return {
        from: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(),
        to: new Date(now.getFullYear(), now.getMonth(), 1).getTime() - 1,
      }
    case "year":
      return { from: new Date(now.getFullYear(), 0, 1).getTime(), to: end }
    case "lastYear":
      return { from: new Date(now.getFullYear() - 1, 0, 1).getTime(), to: new Date(now.getFullYear(), 0, 1).getTime() - 1 }
    default:
      return { from: 0, to: end }
  }
}

const search = z.object({
  range: z
    .enum(Object.keys(RANGES) as [RangeKey, ...RangeKey[]])
    .optional()
    .catch(undefined),
  bucket: z.enum(["day", "month", "year"]).optional().catch(undefined),
})

export const Route = createFileRoute("/admin/")({
  validateSearch: search,
  loaderDeps: ({ search }) => ({ range: search.range ?? "30d", bucket: search.bucket ?? "day" }),
  loader: ({ deps }) => getDashboard({ data: { ...rangeBounds(deps.range), bucket: deps.bucket } }),
  component: Dashboard,
})

function Dashboard() {
  const data = Route.useLoaderData()
  const search = Route.useSearch()
  const range = search.range ?? "30d"
  const bucket = search.bucket ?? "day"
  const navigate = useNavigate({ from: "/admin/" })
  const t = data.totals
  const maxProfit = Math.max(1, ...data.buckets.map((b) => Math.abs(b.profitCents)), ...data.buckets.map((b) => b.revenueCents))

  return (
    <div>
      <PageHeader
        title="Dashboard"
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="Export" className={buttonVariants({ variant: "outline", size: "icon" })}>
              <DownloadIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
              <DropdownMenuItem
                onClick={() =>
                  downloadText(
                    `profit-by-${bucket}-${range}.csv`,
                    toCsv(
                      data.buckets.map((b) => ({
                        period: b.key,
                        orders: b.orders,
                        gross_sales: (b.grossSalesCents / 100).toFixed(2),
                        discounts: (b.discountCents / 100).toFixed(2),
                        refunds: (b.refundCents / 100).toFixed(2),
                        shipping_charged: (b.shippingChargedCents / 100).toFixed(2),
                        revenue: (b.revenueCents / 100).toFixed(2),
                        product_cost: (b.productCostCents / 100).toFixed(2),
                        shipping_cost: (b.shippingCostCents / 100).toFixed(2),
                        profit: (b.profitCents / 100).toFixed(2),
                        margin_pct: b.marginPercent.toFixed(1),
                      })),
                    ),
                  )
                }
              >
                Export summary (CSV)
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={async () => {
                  const rows = await exportOrders({ data: rangeBounds(range) })
                  downloadText(
                    `orders-${range}.csv`,
                    toCsv(
                      rows.map((o) => ({
                        order: o.orderNumber,
                        placed: new Date(o.createdAt).toISOString(),
                        paid: o.paidAt ? new Date(o.paidAt).toISOString() : null,
                        status: o.status,
                        customer: o.customerName,
                        email: o.customerEmail,
                        subtotal: (o.subtotalCents / 100).toFixed(2),
                        discount_code: o.discountCode,
                        discount: (o.discountCents / 100).toFixed(2),
                        shipping: (o.shippingCents / 100).toFixed(2),
                        tax: (o.taxCents / 100).toFixed(2),
                        total: (o.totalCents / 100).toFixed(2),
                        product_cost: (o.costCents / 100).toFixed(2),
                        shipping_cost: (o.shippingCostCents / 100).toFixed(2),
                        refund: (o.refundCents / 100).toFixed(2),
                        payment: o.paymentMethod,
                        tracking: o.trackingUrl,
                      })),
                    ),
                  )
                }}
              >
                Export orders (CSV)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <SelectField
          label="Period"
          className="sm:w-56"
          value={range}
          options={Object.entries(RANGES).map(([value, label]) => ({ value: value as RangeKey, label }))}
          onValueChange={(v) => navigate({ search: (s) => ({ ...s, range: v }) })}
        />
        <Segmented
          label="Group by"
          value={bucket}
          onChange={(v) => navigate({ search: (s) => ({ ...s, bucket: v as Bucket }) })}
          options={[
            { value: "day", label: "Day" },
            { value: "month", label: "Month" },
            { value: "year", label: "Year" },
          ]}
        />
      </div>

      <div className="mb-4 flex flex-col gap-2">
        {data.awaiting.count > 0 ? (
          <Alert tone="warning">
            <Link to="/admin/orders" search={{ status: "awaiting_payment" }} className="underline">
              {data.awaiting.count} order{data.awaiting.count === 1 ? "" : "s"} awaiting payment ({formatMoney(data.awaiting.totalCents)})
            </Link>
          </Alert>
        ) : null}
        {data.toShip > 0 ? (
          <Alert tone="info">
            <Link to="/admin/orders" search={{ status: "paid" }} className="underline">
              {data.toShip} paid order{data.toShip === 1 ? "" : "s"} ready to ship
            </Link>
          </Alert>
        ) : null}
        {t.ordersMissingCost > 0 ? (
          <Alert tone="warning">
            {t.ordersMissingCost} order{t.ordersMissingCost === 1 ? " has" : "s have"} products with no cost entered, so profit is
            overstated.{" "}
            <Link to="/admin/products" className="underline">
              Add costs
            </Link>
          </Alert>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Profit" value={formatMoney(t.profitCents)} hint={`${formatPercent(t.marginPercent)} margin`} />
        <Stat label="Revenue" value={formatMoney(t.revenueCents)} hint={`${t.orders} paid order${t.orders === 1 ? "" : "s"}`} />
        <Stat
          label="Product cost"
          value={formatMoney(t.productCostCents)}
          hint={t.shippingCostCents ? `+ ${formatMoney(t.shippingCostCents)} shipping` : undefined}
        />
        <Stat
          label="Avg order"
          value={formatMoney(t.averageOrderCents)}
          hint={t.discountCents ? `${formatMoney(t.discountCents)} in discounts` : undefined}
        />
      </div>

      <section className="card mt-4 p-4">
        <h2 className="font-semibold">Profit by {bucket}</h2>
        {data.buckets.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No paid orders in this period.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-col gap-2">
              {data.buckets.slice(0, 31).map((b) => (
                <div key={b.key} className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-2 text-sm">
                  <span className="truncate text-muted-foreground">{b.label}</span>
                  <div className="relative h-5 rounded bg-muted" aria-hidden="true">
                    <div
                      className="absolute inset-y-0 left-0 rounded bg-muted"
                      style={{ width: `${(b.revenueCents / maxProfit) * 100}%` }}
                    />
                    <div
                      className={cx("absolute inset-y-0 left-0 rounded", b.profitCents >= 0 ? "bg-primary" : "bg-red-500")}
                      style={{ width: `${(Math.abs(b.profitCents) / maxProfit) * 100}%` }}
                    />
                  </div>
                  <span className="text-right font-medium tabular-nums">{formatMoney(b.profitCents)}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Dark bar is profit, light bar is revenue.</p>
            <div className="table-wrap mt-4">
              <table className="table">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th className="text-right">Orders</th>
                    <th className="text-right">Revenue</th>
                    <th className="text-right">Cost</th>
                    <th className="text-right">Profit</th>
                    <th className="text-right">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {data.buckets.map((b) => (
                    <tr key={b.key}>
                      <td className="whitespace-nowrap">{b.label}</td>
                      <td className="text-right tabular-nums">{b.orders}</td>
                      <td className="text-right tabular-nums">{formatMoney(b.revenueCents)}</td>
                      <td className="text-right tabular-nums">{formatMoney(b.productCostCents + b.shippingCostCents)}</td>
                      <td className="text-right font-medium tabular-nums">{formatMoney(b.profitCents)}</td>
                      <td className="text-right tabular-nums">{formatPercent(b.marginPercent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="card mt-4 p-4">
        <h2 className="font-semibold">How profit is worked out</h2>
        <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Sales at customer prices</dt>
          <dd className="text-right tabular-nums">{formatMoney(t.grossSalesCents)}</dd>
          <dt className="text-muted-foreground">− Discount codes</dt>
          <dd className="text-right tabular-nums">{formatMoney(t.discountCents)}</dd>
          <dt className="text-muted-foreground">− Refunds</dt>
          <dd className="text-right tabular-nums">{formatMoney(t.refundCents)}</dd>
          <dt className="text-muted-foreground">+ Shipping charged</dt>
          <dd className="text-right tabular-nums">{formatMoney(t.shippingChargedCents)}</dd>
          <dt className="text-muted-foreground">− Product cost</dt>
          <dd className="text-right tabular-nums">{formatMoney(t.productCostCents)}</dd>
          <dt className="text-muted-foreground">− Shipping you paid</dt>
          <dd className="text-right tabular-nums">{formatMoney(t.shippingCostCents)}</dd>
          <dt className="border-t border-border pt-1 font-semibold">Profit</dt>
          <dd className="border-t border-border pt-1 text-right font-semibold tabular-nums">{formatMoney(t.profitCents)}</dd>
        </dl>
        {t.taxCollectedCents ? (
          <p className="mt-2 text-xs text-muted-foreground">Tax collected ({formatMoney(t.taxCollectedCents)}) is left out of profit.</p>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-4">
          <h2 className="font-semibold">Products by profit</h2>
          <div className="table-wrap mt-2">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="text-right">Units</th>
                  <th className="text-right">Revenue</th>
                  <th className="text-right">Profit</th>
                </tr>
              </thead>
              <tbody>
                {data.products.slice(0, 15).map((p) => (
                  <tr key={`${p.name}-${p.strength}`}>
                    <td>
                      {p.name} <span className="text-muted-foreground">{p.strength}</span>
                    </td>
                    <td className="text-right tabular-nums">{p.units}</td>
                    <td className="text-right tabular-nums">{formatMoney(p.revenue)}</td>
                    <td className="text-right font-medium tabular-nums">{formatMoney(p.profit)}</td>
                  </tr>
                ))}
                {data.products.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-muted-foreground">
                      Nothing sold yet
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card p-4">
          <h2 className="font-semibold">Customers by profit</h2>
          <div className="table-wrap mt-2">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th className="text-right">Orders</th>
                  <th className="text-right">Revenue</th>
                  <th className="text-right">Profit</th>
                </tr>
              </thead>
              <tbody>
                {data.customers.slice(0, 15).map((c) => (
                  <tr key={c.userId}>
                    <td>
                      <Link
                        to="/admin/customers/$id"
                        params={{ id: String(c.userId) }}
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        {c.name}
                      </Link>
                    </td>
                    <td className="text-right tabular-nums">{c.orders}</td>
                    <td className="text-right tabular-nums">{formatMoney(c.revenueCents)}</td>
                    <td className="text-right font-medium tabular-nums">{formatMoney(c.profitCents)}</td>
                  </tr>
                ))}
                {data.customers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-muted-foreground">
                      No customers yet
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
