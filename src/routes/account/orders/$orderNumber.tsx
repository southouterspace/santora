import { createFileRoute, Link } from "@tanstack/react-router"
import { searchParams, bool } from "~/lib/search"
import { useFormatDate } from "~/lib/dates"
import { PaymentPanel } from "~/components/payment-panel"
import { Alert, StatusBadge, buttonClass, cx } from "~/components/ui"
import { formatMoney } from "~/lib/money"
import { getMyOrder } from "~/server/fns/shop"
import { fillCopy } from "~/lib/copy"
import { useCopy } from "~/lib/use-copy"

const validateSearch = searchParams({ placed: bool })

export const Route = createFileRoute("/account/orders/$orderNumber")({
  validateSearch,
  loader: ({ params }) => getMyOrder({ data: { orderNumber: params.orderNumber } }),
  component: OrderPage,
})

function OrderPage() {
  const fmt = useFormatDate()
  const { order, items, events, payment, storeName } = Route.useLoaderData()
  const { placed } = Route.useSearch()
  const awaiting = order.status === "awaiting_payment"
  const hasTracking = Boolean(order.trackingUrl || order.trackingNumber)
  const hasSide = awaiting || hasTracking || Boolean(order.shipAddress)
  const copy = useCopy()
  const vars = { orderNumber: order.orderNumber, total: formatMoney(order.totalCents) }

  return (
    <div className={cx("page mx-auto max-w-3xl px-4 pt-6 pb-16", hasSide && "lg:max-w-6xl")}>
      <Link to="/account" className="back-link self-start text-sm text-primary underline">
        My Account
      </Link>
      <div className="mt-2 mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Order {order.orderNumber}</h1>
        <StatusBadge status={order.status} />
      </div>

      {placed ? (
        <div className="mb-4">
          <Alert tone="success">{fillCopy(copy["order.placedAlert"], vars)}</Alert>
        </div>
      ) : null}

      {/* Phones: one column in the order set by the order-* classes. Wide screens: items and history left, the rest right. */}
      <div className={cx("flex flex-col gap-6", hasSide && "lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start")}>
        {hasSide ? (
          <div className="contents lg:order-2 lg:flex lg:flex-col lg:gap-6">
            {awaiting ? (
              <div className="max-lg:order-1">
                <PaymentPanel
                  payment={payment}
                  method={order.paymentMethod}
                  totalCents={order.totalCents}
                  orderNumber={order.orderNumber}
                  storeName={storeName}
                />
              </div>
            ) : null}
            {hasTracking ? (
              <section className="card p-4 max-lg:order-2">
                <h2 className="font-semibold">Shipping</h2>
                {order.trackingStatus ? <p className="mt-1 text-sm capitalize">{order.trackingStatus}</p> : null}
                {order.trackingEta && order.status !== "delivered" ? (
                  <p className="text-sm text-muted-foreground">Expected {fmt(order.trackingEta, "weekday")}</p>
                ) : null}
                {order.deliveredAt ? <p className="text-sm text-muted-foreground">Delivered {fmt(order.deliveredAt)}</p> : null}
                {order.trackingNumber ? <p className="mt-1 text-sm text-muted-foreground">Tracking {order.trackingNumber}</p> : null}
                {order.trackingUrl ? (
                  <a
                    href={order.trackingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonClass("secondary", "md", "mt-3 w-full sm:w-auto")}
                  >
                    Track package
                  </a>
                ) : null}
              </section>
            ) : null}
            {order.shipAddress ? (
              <section className="card p-4 text-sm max-lg:order-4">
                <h2 className="font-semibold">Ship to</h2>
                <p className="mt-1 whitespace-pre-line text-muted-foreground">
                  {order.customerName}
                  {"\n"}
                  {[
                    order.shipAddress.line1,
                    order.shipAddress.line2,
                    `${order.shipAddress.city}, ${order.shipAddress.state} ${order.shipAddress.postalCode}`,
                  ]
                    .filter(Boolean)
                    .join("\n")}
                </p>
              </section>
            ) : null}
          </div>
        ) : null}
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <section className="card divide-y divide-border/60 max-lg:order-3">
            {items.map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="font-medium">{i.name}</div>
                  <div className="text-sm text-muted-foreground">
                    {i.strength} · {i.quantity} × {formatMoney(i.unitPriceCents)}
                  </div>
                </div>
                <div className="font-medium tabular-nums">{formatMoney(i.unitPriceCents * i.quantity)}</div>
              </div>
            ))}
            <dl className="flex flex-col gap-1 px-4 py-3 text-sm">
              <Line label="Subtotal" value={formatMoney(order.subtotalCents)} />
              {order.discountCents ? (
                <Line
                  label={`Discount${order.discountCode ? ` (${order.discountCode})` : ""}`}
                  value={`−${formatMoney(order.discountCents)}`}
                />
              ) : null}
              {order.shippingCents ? <Line label="Shipping" value={formatMoney(order.shippingCents)} /> : null}
              {order.taxCents ? <Line label="Tax" value={formatMoney(order.taxCents)} /> : null}
              {order.refundCents ? <Line label="Refunded" value={`−${formatMoney(order.refundCents)}`} /> : null}
              <div className="mt-1 flex justify-between text-base font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatMoney(order.totalCents)}</dd>
              </div>
            </dl>
          </section>
          <section className="card p-4 max-lg:order-5">
            <h2 className="font-semibold">History</h2>
            <ol className="mt-3 flex flex-col gap-2">
              {events.map((e) => (
                <li key={e.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                  <span className="flex-1">{e.message}</span>
                  <time className="text-muted-foreground">{fmt(e.createdAt)}</time>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}
