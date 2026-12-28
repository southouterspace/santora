import { createFileRoute, Link, useRouter } from "@tanstack/react-router"
import { useFormatDate } from "~/lib/dates"
import { Input } from "~/components/ui/input"
import { Plus } from "lucide-react"
import { useMemo, useState } from "react"
import {
  Alert,
  Btn,
  PageHeader,
  buttonClass,
  Segmented,
  SelectField,
  Sheet,
  StatusBadge,
  TextAreaField,
  TextField,
  cx,
  errorMessage,
  formValues,
  toast,
  SelectAllRow,
  SelectionBar,
} from "~/components/ui"
import { centsToInput, formatMoney, formatPercent, parseMoney } from "~/lib/money"
import type { PriceSource } from "~/lib/pricing"
import { adminGetCustomer, createAccountLink, saveCustomer, setCustomerPrice } from "~/server/fns/admin"

export const Route = createFileRoute("/admin/customers/$id")({
  loader: ({ params }) => adminGetCustomer({ data: { id: params.id } }),
  component: CustomerPage,
})

type Data = Awaited<ReturnType<typeof adminGetCustomer>>
type Row = Data["products"][number]

const SOURCE_LABEL: Record<PriceSource, string> = {
  list: "List price",
  tier: "Tier",
  customer: "Customer %",
  product_percent: "Custom %",
  product_fixed: "Custom price",
}

function CustomerPage() {
  const fmt = useFormatDate()
  const data = Route.useLoaderData()
  const { viewer } = Route.useRouteContext()
  const router = useRouter()
  const c = data.customer
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [editing, setEditing] = useState<Row[] | null>(null)
  const [detailsError, setDetailsError] = useState<string | null>(null)
  const [tierId, setTierId] = useState(c.tierId ? String(c.tierId) : "none")
  const [status, setStatus] = useState<string>(c.status)
  const [link, setLink] = useState<string | null>(null)

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return data.products.filter((p) => !q || `${p.name} ${p.strength} ${p.category}`.toLowerCase().includes(q))
  }, [data.products, query])

  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <div>
      <Link to="/admin/customers" className="back-link self-start text-sm text-primary underline">
        All customers
      </Link>
      <div className="mt-2">
        <PageHeader title={c.name || c.email} description={c.email} actions={
            <>
              <StatusBadge status={c.status} />
              {viewer.flags.draftOrders && c.status === "active" ? (
                <Link to="/admin/orders/new" search={{ customer: c.id }} className={buttonClass("primary", "sm")}>
                  <Plus /> New order
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <form
            className="card flex flex-col gap-4 p-4"
            onSubmit={async (e) => {
              e.preventDefault()
              setDetailsError(null)
              const v = formValues(e.currentTarget)
              try {
                const res = await saveCustomer({
                  data: {
                    id: c.id,
                    name: v.name,
                    email: v.email,
                    phone: v.phone || null,
                    tierId: tierId === "none" ? null : Number(tierId),
                    percentOff: v.percentOff === "" ? null : Number(v.percentOff),
                    notes: v.notes || null,
                    status: status as "active",
                  },
                })
                if ("error" in res) return setDetailsError(res.error ?? "Couldn't save.")
                toast.success("Customer saved")
                router.invalidate()
              } catch (err) {
                setDetailsError(errorMessage(err))
              }
            }}
          >
            <h2 className="font-semibold">Details & default pricing</h2>
            {detailsError ? <Alert>{detailsError}</Alert> : null}
            <TextField label="Name" name="name" defaultValue={c.name} required />
            <TextField label="Email" name="email" type="email" defaultValue={c.email} required />
            <TextField label="Phone" name="phone" type="tel" defaultValue={c.phone ?? ""} />
            <SelectField
              label="Pricing tier"
              value={tierId}
              onValueChange={setTierId}
              options={[{ value: "none", label: "No tier" }, ...data.tiers.map((t) => ({ value: String(t.id), label: `${t.name} · ${formatPercent(t.percentOff)} off` }))]}
            />
            <TextField
              label="Customer % off list"
              name="percentOff"
              inputMode="decimal"
              defaultValue={c.percentOff?.toString() ?? ""}
              description="Overrides the tier. Leave blank to use the tier."
            />
            <SelectField
              label="Account status"
              value={status}
              onValueChange={setStatus}
              options={[
                { value: "active", label: "Active" },
                { value: "invited", label: "Invited (no password yet)" },
                { value: "pending", label: "Needs approval" },
                { value: "disabled", label: "Disabled (can't sign in)" },
              ]}
            />
            <TextAreaField label="Private notes" name="notes" defaultValue={c.notes ?? ""} rows={2} />
            <Btn type="submit">Save</Btn>
          </form>

          <section className="card flex flex-col gap-3 p-4">
            <h2 className="font-semibold">Sign-in link</h2>
            <p className="text-sm text-muted-foreground">
              {c.status === "invited" ? "They haven't set a password yet." : "Send a link to set or reset their password."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Btn
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const res = await createAccountLink({ data: { id: c.id, send: true } })
                  if ("error" in res) return toast.error(res.error ?? "Failed")
                  setLink(res.link)
                  toast(res.emailed ? "Link emailed" : "Link created. Email isn't set up, so copy it below.")
                }}
              >
                Email a link
              </Btn>
              <Btn
                variant="secondary"
                size="sm"
                onClick={async () => {
                  const res = await createAccountLink({ data: { id: c.id, send: false } })
                  if ("error" in res) return toast.error(res.error ?? "Failed")
                  setLink(res.link)
                }}
              >
                Get link to copy
              </Btn>
            </div>
            {link ? <Input readOnly value={link} className="h-11 text-sm sm:h-10" onFocus={(e) => e.currentTarget.select()} /> : null}
          </section>

          <section className="card p-4">
            <h2 className="font-semibold">Orders</h2>
            {data.orders.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No orders yet.</p> : null}
            <ul className="mt-2 divide-y divide-border/60">
              {data.orders.map((o) => (
                <li key={o.id}>
                  <Link to="/admin/orders/$id" params={{ id: String(o.id) }} className="flex items-center justify-between py-2 text-sm">
                    <span>
                      {o.orderNumber} <span className="text-muted-foreground">· {fmt(o.createdAt)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">{formatMoney(o.totalCents)}</span>
                      <StatusBadge status={o.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Their prices</h2>
              <p className="text-sm text-muted-foreground">Tap a product to give this customer a special price.</p>
            </div>
          </div>
          <Input type="search" aria-label="Search products" placeholder="Search products" value={query} onValueChange={setQuery} className="my-3 h-11 text-base sm:h-10" />
          <SelectAllRow className="border-b border-border/60 px-0" shownIds={rows.map((p) => p.id)} selected={selected} onChange={setSelected} />
          <ul className="divide-y divide-border/60">
            {rows.map((p) => {
              const custom = p.source === "product_fixed" || p.source === "product_percent"
              const margin = p.costCents !== null && p.priceCents > 0 ? ((p.priceCents - p.costCents) / p.priceCents) * 100 : null
              return (
                <li key={p.id} className={cx("flex items-center gap-3 py-2.5", !p.active && "opacity-50")}>
                  <input type="checkbox" aria-label={`Select ${p.name} ${p.strength}`} className="size-4 shrink-0 accent-primary" checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
                  <button type="button" onClick={() => setEditing([p])} className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left">
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {p.name} <span className="font-normal text-muted-foreground">{p.strength}</span>
                      </div>
                      <div className={cx("text-xs", custom ? "font-medium text-primary" : "text-muted-foreground")}>
                        {SOURCE_LABEL[p.source]}
                        {p.rule?.percentOff != null ? ` · ${formatPercent(p.rule.percentOff)} off` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-sm">
                      <div className="font-semibold tabular-nums">{formatMoney(p.priceCents)}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {p.priceCents !== p.listPriceCents ? <span className="line-through">{formatMoney(p.listPriceCents)}</span> : "List"}
                        {margin !== null ? <span className={cx("ml-1", margin < 0 && "text-destructive")}> · {formatPercent(margin, 0)}</span> : null}
                      </div>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      <PriceSheet
        userId={c.id}
        rows={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          setSelected(new Set())
          router.invalidate()
        }}
      />
      <SelectionBar count={selected.size} onClear={() => setSelected(new Set())}>
        <Btn size="sm" onClick={() => setEditing(data.products.filter((p) => selected.has(p.id)))}>
          Set price
        </Btn>
      </SelectionBar>
      {selected.size > 0 ? <div className="h-20" aria-hidden="true" /> : null}
    </div>
  )
}

function PriceSheet({ userId, rows, onClose, onSaved }: { userId: string; rows: Row[] | null; onClose: () => void; onSaved: () => void }) {
  const single = rows?.length === 1 ? rows[0] : null
  const [mode, setMode] = useState<"fixed" | "percent">(single?.rule?.percentOff != null ? "percent" : "fixed")
  const [error, setError] = useState<string | null>(null)

  return (
    <Sheet
      open={!!rows}
      onOpenChange={(o) => !o && onClose()}
      title={single ? `${single.name} ${single.strength}` : `${rows?.length ?? 0} products`}
      description={single ? `List ${formatMoney(single.listPriceCents)}${single.costCents !== null ? ` · Your cost ${formatMoney(single.costCents)}` : ""}` : "Set one price rule for all selected products."}
    >
      <form
        key={rows?.map((r) => r.id).join(",")}
        className="flex flex-col gap-4 pb-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          const v = formValues(e.currentTarget)
          const ids = rows!.map((r) => r.id)
          try {
            if (mode === "fixed") {
              const cents = parseMoney(v.price)
              if (cents === null) return setError("Enter a price.")
              await setCustomerPrice({ data: { userId, productIds: ids, rule: { fixedPriceCents: cents, percentOff: null } } })
            } else {
              const pct = Number(v.percent)
              if (!Number.isFinite(pct) || pct < 0 || pct > 100) return setError("Enter a percent from 0 to 100.")
              await setCustomerPrice({ data: { userId, productIds: ids, rule: { fixedPriceCents: null, percentOff: pct } } })
            }
            toast.success("Price saved")
            onSaved()
          } catch (err) {
            setError(errorMessage(err))
          }
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        <Segmented
          label="Price type"
          value={mode}
          onChange={setMode}
          className="w-full"
          options={[
            { value: "fixed", label: "Exact price" },
            { value: "percent", label: "% off list" },
          ]}
        />
        {mode === "fixed" ? (
          <TextField
            label="Their price ($)"
            name="price"
            inputMode="decimal"
            defaultValue={single?.rule?.fixedPriceCents != null ? centsToInput(single.rule.fixedPriceCents) : ""}
            description="Stays the same even if you change the list price."
            required
          />
        ) : (
          <TextField
            label="Percent off list"
            name="percent"
            inputMode="decimal"
            defaultValue={single?.rule?.percentOff?.toString() ?? ""}
            description="Follows the list price when it changes."
            required
          />
        )}
        <Btn type="submit" size="lg">
          Save price
        </Btn>
        {rows?.some((r) => r.rule) ? (
          <Btn
            variant="ghost"
            onClick={async () => {
              await setCustomerPrice({ data: { userId, productIds: rows!.map((r) => r.id), rule: null } })
              toast("Back to their default pricing")
              onSaved()
            }}
          >
            Remove special price
          </Btn>
        ) : null}
      </form>
    </Sheet>
  )
}
