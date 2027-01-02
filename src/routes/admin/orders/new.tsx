import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { searchParams, int, str } from "~/lib/search"
import { useEffect, useMemo, useState } from "react"
import {
  Alert,
  Btn,
  PageHeader,
  QtyInput,
  Segmented,
  SelectField,
  TextAreaField,
  TextField,
  cx,
  errorMessage,
  toast,
} from "~/components/ui"
import { Input } from "~/components/ui/input"
import { Spinner } from "~/components/ui/spinner"
import { CheckIcon } from "lucide-react"
import { PaymentMethodLabel } from "~/components/payment-logos"
import { formatMoney } from "~/lib/money"
import { adminCustomerCatalog, adminDeleteDraft, adminDraftSetup, adminQuote, adminSaveOrder } from "~/server/fns/drafts"
import type { PaymentMethod } from "~/server/schema"

const validateSearch = searchParams({ draft: int, customer: str })

export const Route = createFileRoute("/admin/orders/new")({
  validateSearch,
  loaderDeps: ({ search }) => ({ draft: search.draft, customer: search.customer }),
  loader: ({ deps }) => adminDraftSetup({ data: { draftId: deps.draft, customerId: deps.customer } }),
  component: NewOrderPage,
})

type Catalog = Awaited<ReturnType<typeof adminCustomerCatalog>>
type Quote = Awaited<ReturnType<typeof adminQuote>>

function NewOrderPage() {
  const setup = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const draft = setup.draft

  const [userId, setUserId] = useState<string>(draft?.userId ?? search.customer ?? "")
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [qty, setQty] = useState<Record<number, number>>(() =>
    Object.fromEntries((draft?.items ?? []).map((i) => [i.productId, i.quantity])),
  )
  const [code, setCode] = useState(draft?.code ?? "")
  const [codeInput, setCodeInput] = useState(draft?.code ?? "")
  const [checkingCode, setCheckingCode] = useState(false)
  const [payment, setPayment] = useState<PaymentMethod>(draft?.paymentMethod ?? "venmo")
  const [form, setForm] = useState({
    name: draft?.name ?? "",
    phone: draft?.phone ?? "",
    line1: draft?.address?.line1 ?? "",
    line2: draft?.address?.line2 ?? "",
    city: draft?.address?.city ?? "",
    state: draft?.address?.state ?? "",
    postalCode: draft?.address?.postalCode ?? "",
    note: draft?.note ?? "",
    adminNote: draft?.adminNote ?? "",
  })
  const [query, setQuery] = useState("")
  const [showAll, setShowAll] = useState(false)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<"draft" | "place" | "delete" | null>(null)

  // Load the customer's prices, and fill their details in when starting fresh.
  useEffect(() => {
    if (!userId) return setCatalog(null)
    let stale = false
    adminCustomerCatalog({ data: { userId } }).then((c) => {
      if (stale) return
      setCatalog(c)
      if (!draft || draft.userId !== userId) {
        setForm((f) => ({
          ...f,
          name: c.profile.name,
          phone: c.profile.phone,
          line1: c.profile.line1,
          line2: c.profile.line2,
          city: c.profile.city,
          state: c.profile.state,
          postalCode: c.profile.postalCode,
        }))
      }
    })
    return () => {
      stale = true
    }
  }, [userId, draft])

  const items = useMemo(
    () => Object.entries(qty).filter(([, q]) => q > 0).map(([id, q]) => ({ productId: Number(id), quantity: q })),
    [qty],
  )

  useEffect(() => {
    if (!userId || items.length === 0) {
      setCheckingCode(false)
      return setQuote(null)
    }
    const t = setTimeout(() => {
      adminQuote({ data: { userId, items, code: code.trim() || null } })
        .then(setQuote, () => setQuote(null))
        .finally(() => setCheckingCode(false))
    }, 250)
    return () => clearTimeout(t)
  }, [userId, items, code])

  const products = useMemo(() => {
    const list = catalog?.products ?? []
    const q = query.trim().toLowerCase()
    const matches = q
      ? list.filter((p) => `${p.name} ${p.strength} ${p.category ?? ""}`.toLowerCase().includes(q))
      : list
    // Products already in the order stay on top so they're easy to adjust.
    const sorted = [...matches].sort((a, b) => Number((qty[b.id] ?? 0) > 0) - Number((qty[a.id] ?? 0) > 0))
    if (q || showAll) return sorted
    // Keep the page short on a phone: what's in the order, plus a few to start from.
    const inOrder = sorted.filter((p) => (qty[p.id] ?? 0) > 0)
    const rest = sorted.filter((p) => !(qty[p.id] ?? 0)).slice(0, Math.max(0, 6 - inOrder.length))
    return [...inOrder, ...rest]
  }, [catalog, query, qty, showAll])
  const hiddenCount = (catalog?.products.length ?? 0) - products.length

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }))
  const hasAddress = !!(form.line1 && form.city && form.state && form.postalCode)

  async function save(place: boolean) {
    setError(null)
    setBusy(place ? "place" : "draft")
    try {
      const res = await adminSaveOrder({
        data: {
          draftId: draft?.id,
          userId,
          items,
          code: code.trim() || null,
          codeApplied: !!quote?.quote.discountCode,
          paymentMethod: payment,
          name: form.name,
          phone: form.phone,
          address: hasAddress
            ? { line1: form.line1, line2: form.line2, city: form.city, state: form.state, postalCode: form.postalCode }
            : null,
          note: form.note,
          adminNote: form.adminNote,
          place,
        },
      })
      if ("error" in res) {
        if (res.refresh) adminQuote({ data: { userId, items, code: code.trim() || null } }).then(setQuote, () => {})
        return setError(res.error)
      }
      toast.success(place ? `Order ${res.orderNumber} placed` : "Draft saved")
      if (place) navigate({ to: "/admin/orders/$id", params: { id: String(res.id) } })
      else navigate({ to: "/admin/orders/new", search: { draft: res.id }, replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  async function remove() {
    if (!draft) return
    setBusy("delete")
    try {
      await adminDeleteDraft({ data: { id: draft.id } })
      toast.success("Draft deleted")
      navigate({ to: "/admin/orders", search: { status: "draft" } })
    } finally {
      setBusy(null)
    }
  }

  const customerOptions = setup.customers.map((c) => ({ value: c.id, label: c.name ? `${c.name} · ${c.email}` : c.email }))
  const count = items.reduce((n, i) => n + i.quantity, 0)

  return (
    <div className="pb-28">
      <Link to="/admin/orders" className="back-link self-start text-sm text-primary underline">
        All orders
      </Link>
      <PageHeader
        title={draft ? `Draft ${draft.orderNumber}` : "New order"}
        description="Hidden from the customer until you place it."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <section className="card flex flex-col gap-3 p-4">
            <h2 className="font-semibold">Customer</h2>
            {draft ? (
              <p className="text-sm">{customerOptions.find((c) => c.value === userId)?.label}</p>
            ) : (
              <SelectField
                label="Order for"
                options={customerOptions}
                value={userId || null}
                placeholder="Pick a customer"
                onValueChange={(v) => {
                  setUserId(v)
                  setQty({})
                }}
              />
            )}
          </section>

          {userId ? (
            <section className="card p-4">
              <h2 className="font-semibold">Products</h2>
              <Input
                type="search"
                aria-label="Search products"
                placeholder="Search products"
                value={query}
                onValueChange={setQuery}
                className="my-3 h-11 text-base sm:h-10"
              />
              {!catalog ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Loading their prices…</p>
              ) : (
                <ul className="divide-y divide-border/60">
                  {products.map((p) => (
                    <li key={p.id} className={cx("flex items-center gap-3 py-2.5", p.soldOut && "opacity-60")}>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">
                          {p.name} <span className="font-normal text-muted-foreground">{p.strength}</span>
                        </div>
                        <div className="text-sm tabular-nums">
                          {formatMoney(p.priceCents)}
                          {p.priceCents < p.listPriceCents ? (
                            <span className="ml-1.5 text-muted-foreground line-through">{formatMoney(p.listPriceCents)}</span>
                          ) : null}
                          {p.soldOut ? <span className="ml-1.5 text-destructive">Sold out</span> : null}
                        </div>
                      </div>
                      <QtyInput
                        label={`${p.name} ${p.strength}`}
                        value={qty[p.id] ?? 0}
                        max={p.stock ?? 999}
                        onChange={(n) => setQty((q) => ({ ...q, [p.id]: n }))}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {catalog && !query.trim() && hiddenCount > 0 ? (
                <Btn variant="ghost" className="mt-2 w-full" onClick={() => setShowAll(true)}>
                  Show all {catalog.products.length} products
                </Btn>
              ) : null}
              {showAll && !query.trim() ? (
                <Btn variant="ghost" className="mt-2 w-full" onClick={() => setShowAll(false)}>
                  Show only this order
                </Btn>
              ) : null}
            </section>
          ) : null}

          {userId ? (
            <section className="card flex flex-col gap-3 p-4">
              <h2 className="font-semibold">Ship to</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField label="Name" name="name" value={form.name} onValueChange={set("name")} />
                <TextField label="Phone" name="phone" type="tel" value={form.phone} onValueChange={set("phone")} />
              </div>
              {setup.collectAddress ? (
                <>
                  <TextField label="Street address" name="line1" value={form.line1} onValueChange={set("line1")} />
                  <TextField label="Apt, suite (optional)" name="line2" value={form.line2} onValueChange={set("line2")} />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <TextField label="City" name="city" value={form.city} onValueChange={set("city")} />
                    <TextField label="State" name="state" value={form.state} onValueChange={set("state")} />
                    <TextField label="ZIP" name="postalCode" value={form.postalCode} onValueChange={set("postalCode")} />
                  </div>
                </>
              ) : null}
              <TextAreaField label="Note for the customer (optional)" name="note" value={form.note} onValueChange={set("note")} rows={2} />
              <TextAreaField label="Private note" name="adminNote" value={form.adminNote} onValueChange={set("adminNote")} rows={2} />
            </section>
          ) : null}
        </div>

        {userId ? (
          <aside className="flex flex-col gap-6 lg:sticky lg:top-32 lg:self-start">
            <section className="card flex flex-col gap-3 p-4">
              <h2 className="font-semibold">Payment</h2>
              <Segmented
                label="Payment method"
                value={payment}
                onChange={setPayment}
                options={[
                  { value: "venmo", label: <PaymentMethodLabel method="venmo" mono />, text: "Venmo" },
                  { value: "zelle", label: <PaymentMethodLabel method="zelle" mono />, text: "Zelle" },
                ]}
              />
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const next = codeInput.trim().toUpperCase()
                  if (!next || next === code) return
                  if (items.length) setCheckingCode(true)
                  setCode(next)
                }}
              >
                <TextField
                  label="Discount code"
                  name="code"
                  className="flex-1"
                  value={codeInput}
                  onValueChange={(v) => setCodeInput(v.toUpperCase())}
                  autoComplete="off"
                  disabled={checkingCode}
                  maxLength={64}
                  end={
                    code && quote && !quote.codeMessage && !checkingCode ? (
                      <CheckIcon aria-label="Code applied" className="size-5 text-brand-ink" />
                    ) : null
                  }
                />
                {checkingCode ? (
                  <Btn type="button" variant="secondary" className="min-w-28" disabled>
                    <Spinner data-icon="inline-start" />
                    Checking
                  </Btn>
                ) : code ? (
                  <Btn
                    type="button"
                    variant="secondary"
                    className="min-w-28"
                    onClick={() => {
                      setCode("")
                      setCodeInput("")
                    }}
                  >
                    Remove
                  </Btn>
                ) : (
                  <Btn type="submit" variant="secondary" className="min-w-28" disabled={!codeInput.trim()}>
                    Apply
                  </Btn>
                )}
              </form>
              {quote?.codeMessage && code && !checkingCode ? <p className="text-sm text-destructive">{quote.codeMessage}</p> : null}
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-border pt-3 text-sm">
                {quote ? (
                  <>
                    {quote.quote.listSubtotalCents > quote.quote.subtotalCents ? (
                      <>
                        <dt className="text-muted-foreground">List price</dt>
                        <dd className="text-right text-muted-foreground tabular-nums line-through">
                          {formatMoney(quote.quote.listSubtotalCents)}
                        </dd>
                      </>
                    ) : null}
                    <dt className="text-muted-foreground">Subtotal</dt>
                    <dd className="text-right tabular-nums">{formatMoney(quote.quote.subtotalCents)}</dd>
                    {quote.quote.discountCents ? (
                      <>
                        <dt className="text-muted-foreground">Discount</dt>
                        <dd className="text-right tabular-nums">−{formatMoney(quote.quote.discountCents)}</dd>
                      </>
                    ) : null}
                    {quote.quote.shippingCents ? (
                      <>
                        <dt className="text-muted-foreground">Shipping</dt>
                        <dd className="text-right tabular-nums">{formatMoney(quote.quote.shippingCents)}</dd>
                      </>
                    ) : null}
                    {quote.quote.taxCents ? (
                      <>
                        <dt className="text-muted-foreground">Tax</dt>
                        <dd className="text-right tabular-nums">{formatMoney(quote.quote.taxCents)}</dd>
                      </>
                    ) : null}
                    <dt className="font-semibold">Total</dt>
                    <dd className="text-right font-semibold tabular-nums">{formatMoney(quote.quote.totalCents)}</dd>
                    <dt className="text-muted-foreground">Your profit</dt>
                    <dd className="text-right text-muted-foreground tabular-nums">
                      {formatMoney(quote.quote.subtotalCents - quote.quote.discountCents - quote.quote.costCents)}
                    </dd>
                  </>
                ) : (
                  <dd className="col-span-2 text-muted-foreground">Add products to see the total.</dd>
                )}
              </dl>
              {quote?.problems.length ? <Alert tone="warning">{quote.problems.join(" ")}</Alert> : null}
              {error ? <Alert>{error}</Alert> : null}
              <div className="flex flex-col gap-2">
                <Btn onClick={() => save(true)} disabled={!items.length || !!busy}>
                  {busy === "place" ? "Placing…" : quote ? `Place order · ${formatMoney(quote.quote.totalCents)}` : "Place order"}
                </Btn>
                <Btn variant="secondary" onClick={() => save(false)} disabled={!items.length || !!busy}>
                  {busy === "draft" ? "Saving…" : draft ? "Save draft" : "Save as draft"}
                </Btn>
                {draft ? (
                  <Btn variant="danger" onClick={remove} disabled={!!busy}>
                    Delete draft
                  </Btn>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                Placing it gives it an order number, emails the customer their confirmation and payment details, and
                emails you. {count ? `${count} item${count === 1 ? "" : "s"}.` : ""}
              </p>
            </section>
          </aside>
        ) : null}
      </div>
    </div>
  )
}
