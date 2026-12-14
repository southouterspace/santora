import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { Input } from "@ui-sdk/react/input"
import { useEffect, useState } from "react"
import { z } from "zod"
import { PageHeader, StatusBadge, STATUS_LABEL, cx } from "~/components/ui"
import { formatMoney } from "~/lib/money"
import { adminListOrders } from "~/server/fns/admin"

const FILTERS = ["all", "awaiting_payment", "paid", "shipped", "delivered", "cancelled", "refunded"] as const

export const Route = createFileRoute("/admin/orders/")({
  validateSearch: z.object({ status: z.enum(FILTERS).optional().catch(undefined), q: z.string().optional().catch(undefined) }),
  loaderDeps: ({ search }) => ({ status: search.status ?? "all", q: search.q }),
  loader: ({ deps }) => adminListOrders({ data: { status: deps.status, q: deps.q } }),
  component: OrdersPage,
})

function OrdersPage() {
  const { orders, counts } = Route.useLoaderData()
  const search = Route.useSearch()
  const status = search.status ?? "all"
  const q = search.q
  const navigate = useNavigate({ from: "/admin/orders/" })
  const [text, setText] = useState(q ?? "")

  useEffect(() => {
    const t = setTimeout(() => {
      if ((q ?? "") !== text) navigate({ search: (s) => ({ ...s, q: text || undefined }), replace: true })
    }, 300)
    return () => clearTimeout(t)
  }, [text, q, navigate])

  const total = Object.values(counts).reduce((a, b) => a + b, 0)

  return (
    <div>
      <PageHeader title="Orders" />
      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {FILTERS.map((f) => (
          <Link
            key={f}
            to="/admin/orders"
            search={(s) => ({ ...s, status: f })}
            className={cx(
              "shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap",
              status === f ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-700",
            )}
          >
            {f === "all" ? "All" : STATUS_LABEL[f]} <span className="opacity-70">{f === "all" ? total : (counts[f] ?? 0)}</span>
          </Link>
        ))}
      </div>
      <Input type="search" aria-label="Search orders" placeholder="Search order #, name or email" value={text} onValueChange={setText} className="input mb-3" />
      {orders.length === 0 ? (
        <div className="card p-8 text-center text-gray-500">No orders here.</div>
      ) : (
        <ul className="card divide-y divide-gray-100">
          {orders.map((o) => (
            <li key={o.id}>
              <Link to="/admin/orders/$id" params={{ id: String(o.id) }} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50">
                <div className="min-w-0">
                  <div className="font-medium">
                    {o.orderNumber} <span className="font-normal text-gray-600">· {o.customerName}</span>
                  </div>
                  <div className="text-sm text-gray-500">
                    {new Date(o.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    {o.paymentMethod ? ` · ${o.paymentMethod === "venmo" ? "Venmo" : "Zelle"}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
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
