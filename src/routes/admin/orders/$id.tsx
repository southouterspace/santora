import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { fromDateInput, toDateInput, useFormatDate, useStoreTimeZone } from "~/lib/dates"
import { useState } from "react"
import {
  Alert,
  Btn,
  CheckField,
  SelectField,
  Sheet,
  StatusBadge,
  TextAreaField,
  TextField,
  errorMessage,
  formValues,
  toast,
} from "~/components/ui"
import { centsToInput, formatMoney, formatPercent, parseMoney } from "~/lib/money"
import { orderProfit } from "~/lib/profit"
import { CARRIERS, parseTrackingInput, type Carrier } from "~/lib/tracking"
import { adminGetOrder, refreshTracking, setOrderStatus, setOrderTracking, updateOrderMoney } from "~/server/fns/admin"

export const Route = createFileRoute("/admin/orders/$id")({
  loader: async ({ params }) => {
    const res = await adminGetOrder({ data: { id: Number(params.id) } })
    // Drafts open in the order builder, where they can be edited, placed or deleted.
    if (res.order.status === "draft") throw redirect({ to: "/admin/orders/new", search: { draft: res.order.id } })
    return res
  },
  component: AdminOrderPage,
})

type Status = "awaiting_payment" | "paid" | "shipped" | "delivered" | "cancelled" | "refunded"

function AdminOrderPage() {
  const fmt = useFormatDate()
  const { order: o, items, events, trackingProvider } = Route.useLoaderData()
  const router = useRouter()
  const [confirm, setConfirm] = useState<Status | null>(null)
  const [trackingOpen, setTrackingOpen] = useState(false)
  const profit = orderProfit({ ...o, paidAt: o.paidAt ?? 0, missingCost: false })
  const missingCost = items.some((i) => i.unitCostCents === null)
  const address = o.shipAddress
    ? [o.customerName, o.shipAddress.line1, o.shipAddress.line2, `${o.shipAddress.city}, ${o.shipAddress.state} ${o.shipAddress.postalCode}`].filter(Boolean).join("\n")
    : null

  return (
    <div>
      <Link to="/admin/orders" className="back-link self-start text-sm text-primary underline">
        All orders
      </Link>
      <div className="mt-2 mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Order {o.orderNumber}</h1>
          <p className="text-sm text-muted-foreground">
            Placed {fmt(o.createdAt, "dateTime")} · pays by {o.paymentMethod === "venmo" ? "Venmo" : "Zelle"}
          </p>
        </div>
        <StatusBadge status={o.status} />
      </div>

      <div className="card mb-4 flex flex-col gap-2 p-3 *:w-full sm:flex-row sm:flex-wrap sm:*:w-auto">
        {o.status === "awaiting_payment" ? <Btn onClick={() => setConfirm("paid")}>Mark paid</Btn> : null}
        {o.status === "paid" || o.status === "awaiting_payment" ? (
          <Btn variant={o.status === "paid" ? "primary" : "secondary"} onClick={() => setTrackingOpen(true)}>
            Add tracking & ship
          </Btn>
        ) : null}
        {o.status === "shipped" ? <Btn onClick={() => setConfirm("delivered")}>Mark delivered</Btn> : null}
        {o.status === "shipped" || o.status === "delivered" ? (
          <Btn variant="secondary" onClick={() => setTrackingOpen(true)}>
            Edit tracking
          </Btn>
        ) : null}
        {o.status !== "cancelled" && o.status !== "refunded" ? (
          <Btn variant="danger" onClick={() => setConfirm("cancelled")}>
            Cancel order
          </Btn>
        ) : null}
        {o.paidAt && o.status !== "refunded" ? (
          <Btn variant="secondary" onClick={() => setConfirm("refunded")}>
            Refund in full
          </Btn>
        ) : null}
        {o.status === "cancelled" || o.status === "refunded" ? (
          <Btn variant="secondary" onClick={() => setConfirm("awaiting_payment")}>
            Reopen as awaiting payment
          </Btn>
        ) : null}
        {o.status === "paid" ? (
          <Btn variant="secondary" onClick={() => setConfirm("awaiting_payment")}>
            Undo paid
          </Btn>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-4">
          <section className="card">
            <ul className="divide-y divide-border/60">
              {items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <div className="font-medium">
                      {i.name} <span className="font-normal text-muted-foreground">{i.strength}</span>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {i.quantity} × {formatMoney(i.unitPriceCents)}
                      {i.unitPriceCents !== i.listPriceCents ? <span className="ml-1 line-through">{formatMoney(i.listPriceCents)}</span> : null}
                      {" · cost "}
                      {i.unitCostCents === null ? <span className="text-amber-700 dark:text-amber-300">not set</span> : formatMoney(i.unitCostCents)}
                    </div>
                  </div>
                  <div className="font-medium tabular-nums">{formatMoney(i.unitPriceCents * i.quantity)}</div>
                </li>
              ))}
            </ul>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-border px-4 py-3 text-sm">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="text-right tabular-nums">{formatMoney(o.subtotalCents)}</dd>
              {o.discountCents ? (
                <>
                  <dt className="text-muted-foreground">Discount {o.discountCode ? `(${o.discountCode})` : ""}</dt>
                  <dd className="text-right tabular-nums">−{formatMoney(o.discountCents)}</dd>
                </>
              ) : null}
              {o.shippingCents ? (
                <>
                  <dt className="text-muted-foreground">Shipping charged</dt>
                  <dd className="text-right tabular-nums">{formatMoney(o.shippingCents)}</dd>
                </>
              ) : null}
              {o.taxCents ? (
                <>
                  <dt className="text-muted-foreground">Tax</dt>
                  <dd className="text-right tabular-nums">{formatMoney(o.taxCents)}</dd>
                </>
              ) : null}
              <dt className="font-semibold">Customer pays</dt>
              <dd className="text-right font-semibold tabular-nums">{formatMoney(o.totalCents)}</dd>
            </dl>
          </section>

          <section className="card p-4">
            <h2 className="font-semibold">Profit on this order</h2>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Revenue (after discount{o.refundCents ? " and refund" : ""})</dt>
              <dd className="text-right tabular-nums">{formatMoney(profit.revenue)}</dd>
              <dt className="text-muted-foreground">Product cost</dt>
              <dd className="text-right tabular-nums">−{formatMoney(o.costCents)}</dd>
              <dt className="text-muted-foreground">Shipping you paid</dt>
              <dd className="text-right tabular-nums">−{formatMoney(o.shippingCostCents)}</dd>
              <dt className="border-t border-border pt-1 font-semibold">Profit</dt>
              <dd className="border-t border-border pt-1 text-right font-semibold tabular-nums">
                {formatMoney(profit.profit)} {profit.revenue > 0 ? <span className="font-normal text-muted-foreground">({formatPercent((profit.profit / profit.revenue) * 100)})</span> : null}
              </dd>
            </dl>
            {missingCost ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Some items had no cost when ordered, so profit is overstated.</p> : null}
            {!o.paidAt ? <p className="mt-2 text-xs text-muted-foreground">Counts toward the dashboard once marked paid.</p> : null}
          </section>

          <MoneyForm order={o} onSaved={() => router.invalidate()} />
        </div>

        <div className="flex flex-col gap-4">
          <section className="card p-4 text-sm">
            <h2 className="font-semibold">Customer</h2>
            <p className="mt-1">
              <Link to="/admin/customers/$id" params={{ id: String(o.userId) }} className="text-primary underline">
                {o.customerName}
              </Link>
            </p>
            <p>
              <a href={`mailto:${o.customerEmail}`} className="text-muted-foreground underline">
                {o.customerEmail}
              </a>
            </p>
            {o.customerPhone ? (
              <p>
                <a href={`tel:${o.customerPhone}`} className="text-muted-foreground underline">
                  {o.customerPhone}
                </a>
              </p>
            ) : null}
            {address ? (
              <>
                <h3 className="mt-3 font-medium">Ship to</h3>
                <p className="whitespace-pre-line text-muted-foreground">{address}</p>
                <Btn
                  variant="secondary"
                  size="sm"
                  className="mt-2"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(address)
                    toast.success("Address copied")
                  }}
                >
                  Copy address
                </Btn>
              </>
            ) : null}
            {o.customerNote ? (
              <>
                <h3 className="mt-3 font-medium">Customer note</h3>
                <p className="whitespace-pre-line text-muted-foreground">{o.customerNote}</p>
              </>
            ) : null}
            {o.paymentReference ? <p className="mt-3 text-muted-foreground">Payment ref: {o.paymentReference}</p> : null}
          </section>

          <section className="card p-4 text-sm">
            <h2 className="font-semibold">Tracking</h2>
            {o.trackingUrl || o.trackingNumber ? (
              <div className="mt-1 flex flex-col gap-1">
                <p>
                  {o.trackingCarrier ? CARRIERS[o.trackingCarrier as Carrier]?.name : ""} {o.trackingNumber}
                </p>
                {o.trackingStatus ? <p className="capitalize">Status: {o.trackingStatus}</p> : null}
                {o.trackingEta ? <p>ETA {fmt(o.trackingEta, "weekday")}</p> : null}
                {o.trackingCheckedAt ? <p className="text-xs text-muted-foreground">Checked {fmt(o.trackingCheckedAt, "short")}</p> : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {o.trackingUrl ? (
                    <a href={o.trackingUrl} target="_blank" rel="noreferrer" className="text-primary underline">
                      Open carrier page
                    </a>
                  ) : null}
                  {trackingProvider !== "none" ? (
                    <Btn
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        const res = await refreshTracking({ data: { id: o.id } })
                        if ("error" in res) toast.error(res.error ?? "Couldn't refresh")
                        else toast.success("Tracking refreshed")
                        router.invalidate()
                      }}
                    >
                      Refresh status
                    </Btn>
                  ) : null}
                </div>
                {trackingProvider === "none" ? (
                  <p className="mt-1 text-xs text-muted-foreground">Live ETA and delivered status need a tracking service. Turn one on in Settings, or set status by hand below.</p>
                ) : null}
              </div>
            ) : (
              <p className="mt-1 text-muted-foreground">No tracking yet.</p>
            )}
          </section>

          <section className="card p-4 text-sm">
            <h2 className="font-semibold">History</h2>
            <ol className="mt-2 flex flex-col gap-2">
              {events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                  <span className="flex-1">{e.message}</span>
                  <time className="text-xs text-muted-foreground">{fmt(e.createdAt, "short")}</time>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      <StatusSheet orderId={o.id} status={confirm} onClose={() => setConfirm(null)} onDone={() => router.invalidate()} />
      <TrackingSheet
        open={trackingOpen}
        order={o}
        onClose={() => setTrackingOpen(false)}
        onDone={() => {
          setTrackingOpen(false)
          router.invalidate()
        }}
      />
    </div>
  )
}

const CONFIRM_COPY: Record<Status, { title: string; body: string; action: string; notify?: string }> = {
  paid: { title: "Mark as paid", body: "Use this once the Zelle or Venmo payment shows up.", action: "Mark paid", notify: "Email the customer that payment arrived" },
  delivered: { title: "Mark as delivered", body: "", action: "Mark delivered", notify: "Email the customer" },
  cancelled: { title: "Cancel this order?", body: "It won't count toward profit. Any reserved stock goes back.", action: "Cancel order", notify: "Email the customer that it was cancelled" },
  refunded: { title: "Refund in full?", body: "Records a full refund of the products. Send the money back through Zelle or Venmo yourself.", action: "Mark refunded" },
  awaiting_payment: { title: "Move back to awaiting payment?", body: "It will stop counting toward profit until marked paid.", action: "Confirm" },
  shipped: { title: "Mark as shipped", body: "", action: "Mark shipped", notify: "Email the customer" },
}

function StatusSheet({ orderId, status, onClose, onDone }: { orderId: number; status: Status | null; onClose: () => void; onDone: () => void }) {
  const [notify, setNotify] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const copy = status ? CONFIRM_COPY[status] : null
  return (
    <Sheet open={!!status} onOpenChange={(o) => !o && onClose()} title={copy?.title ?? ""} description={copy?.body || undefined}>
      <form
        key={status ?? ""}
        className="flex flex-col gap-4 pb-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          const v = formValues(e.currentTarget)
          try {
            const res = await setOrderStatus({ data: { id: orderId, status: status!, notify: !!copy?.notify && notify, paymentReference: v.ref || undefined } })
            if ("error" in res) return setError(res.error ?? "Failed")
            toast.success("Order updated")
            onClose()
            onDone()
          } catch (err) {
            setError(errorMessage(err))
          }
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        {status === "paid" ? <TextField label="Payment reference (optional)" name="ref" description="Venmo or Zelle confirmation, for your records" /> : null}
        {copy?.notify ? (
          <CheckField checked={notify} onCheckedChange={(c) => setNotify(c === true)}>
            {copy.notify}
          </CheckField>
        ) : null}
        <Btn type="submit" size="lg" variant={status === "cancelled" ? "danger" : "primary"}>
          {copy?.action}
        </Btn>
      </form>
    </Sheet>
  )
}

type OrderT = Awaited<ReturnType<typeof adminGetOrder>>["order"]

function TrackingSheet({ open, order, onClose, onDone }: { open: boolean; order: OrderT; onClose: () => void; onDone: () => void }) {
  const [input, setInput] = useState(order.trackingUrl && !order.trackingNumber ? order.trackingUrl : (order.trackingNumber ?? ""))
  const [carrier, setCarrier] = useState<Carrier | "auto">("auto")
  const [markShipped, setMarkShipped] = useState(order.status === "paid" || order.status === "awaiting_payment")
  const [notify, setNotify] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const detected = input.trim() ? parseTrackingInput(input).carrier : null
  const canShip = order.status === "paid" || order.status === "awaiting_payment"

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title="Tracking" description="Paste a tracking number or the carrier's tracking link.">
      <form
        className="flex flex-col gap-4 pb-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          try {
            const res = await setOrderTracking({
              data: { id: order.id, input, carrier: carrier === "auto" ? undefined : carrier, markShipped: canShip && markShipped, notify },
            })
            if ("error" in res) return setError(res.error ?? "Failed")
            if (res.warning) toast(res.warning)
            else toast.success("Tracking saved")
            onDone()
          } catch (err) {
            setError(errorMessage(err))
          }
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        <TextField label="Tracking number or link" name="tracking" value={input} onValueChange={setInput} autoComplete="off" autoCapitalize="characters" />
        <SelectField<Carrier | "auto">
          label="Carrier"
          value={carrier}
          onValueChange={setCarrier}
          options={[
            { value: "auto", label: detected && detected !== "other" ? `Detect (${CARRIERS[detected].name})` : "Detect automatically" },
            ...(Object.keys(CARRIERS) as Carrier[]).map((k) => ({ value: k, label: CARRIERS[k].name })),
          ]}
        />
        {canShip ? (
          <CheckField checked={markShipped} onCheckedChange={(c) => setMarkShipped(c === true)}>
            Mark as shipped{order.status === "awaiting_payment" ? " (also marks it paid)" : ""}
          </CheckField>
        ) : null}
        {canShip && markShipped ? (
          <CheckField checked={notify} onCheckedChange={(c) => setNotify(c === true)}>
            Email the customer the tracking link
          </CheckField>
        ) : null}
        <Btn type="submit" size="lg">
          Save tracking
        </Btn>
      </form>
    </Sheet>
  )
}

/** Store ETAs at midday so the date reads the same in any nearby time zone. */
const noonOf = (midnight: number | null) => (midnight === null ? null : midnight + 12 * 3_600_000)

function MoneyForm({ order: o, onSaved }: { order: OrderT; onSaved: () => void }) {
  const tz = useStoreTimeZone()
  const [error, setError] = useState<string | null>(null)
  return (
    <form
      className="card flex flex-col gap-4 p-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setError(null)
        const v = formValues(e.currentTarget)
        try {
          await updateOrderMoney({
            data: {
              id: o.id,
              shippingCostCents: parseMoney(v.shippingCost) ?? 0,
              refundCents: parseMoney(v.refund) ?? 0,
              adminNote: v.adminNote || null,
              trackingStatus: v.trackingStatus || null,
              trackingEta: noonOf(fromDateInput(v.trackingEta, tz)),
            },
          })
          toast.success("Saved")
          onSaved()
        } catch (err) {
          setError(errorMessage(err))
        }
      }}
    >
      <h2 className="font-semibold">Costs, refunds & notes</h2>
      {error ? <Alert>{error}</Alert> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField label="Shipping cost" name="shippingCost" inputMode="decimal" defaultValue={centsToInput(o.shippingCostCents)} />
        <TextField label="Partial refund" name="refund" inputMode="decimal" defaultValue={centsToInput(o.refundCents)} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField label="Delivery status" name="trackingStatus" defaultValue={o.trackingStatus ?? ""} placeholder="In transit" />
        <TextField
          label="ETA"
          name="trackingEta"
          type="date"
          inputClassName="min-w-0 appearance-none"
          defaultValue={toDateInput(o.trackingEta, tz)}
        />
      </div>
      <TextAreaField label="Private note" name="adminNote" defaultValue={o.adminNote ?? ""} rows={2} />
      <Btn type="submit" variant="secondary" className="w-full sm:w-auto">
        Save
      </Btn>
    </form>
  )
}
