import { createFileRoute, Link } from "@tanstack/react-router"
import { useFormatDate } from "~/lib/dates"
import { PageHeader, StatusBadge, buttonClass } from "~/components/ui"
import { formatMoney } from "~/lib/money"
import { getMyOrders } from "~/server/fns/shop"
import { useCopy } from "~/lib/use-copy"

export const Route = createFileRoute("/orders/")({
  loader: () => getMyOrders(),
  component: OrdersPage,
})

function OrdersPage() {
  const fmt = useFormatDate()
  const orders = Route.useLoaderData()
  const copy = useCopy()
  return (
    <div className="page mx-auto max-w-3xl px-4 pt-6 pb-16">
      <PageHeader title="My orders" />
      {orders.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-muted-foreground">{copy["orders.empty"]}</p>
          <Link to="/" className={buttonClass("primary", "md", "mt-4")}>
            Browse products
          </Link>
        </div>
      ) : (
        <ul className="card divide-y divide-border/60">
          {orders.map((o) => (
            <li key={o.orderNumber}>
              <Link
                to="/orders/$orderNumber"
                params={{ orderNumber: o.orderNumber }}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted"
              >
                <div>
                  <div className="font-medium">{o.orderNumber}</div>
                  <div className="text-sm text-muted-foreground">{fmt(o.createdAt)}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="font-semibold tabular-nums">{formatMoney(o.totalCents)}</span>
                  <StatusBadge status={o.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
