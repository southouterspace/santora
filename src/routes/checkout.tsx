import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group"
import { cn } from "~/lib/utils"
import { useEffect, useRef, useState } from "react"
import { Spinner } from "~/components/ui/spinner"
import { CheckIcon } from "lucide-react"
import { PaymentMethodLabel } from "~/components/payment-logos"
import {
  Alert,
  Btn,
  CheckField,
  QtyInput,
  TextAreaField,
  TextField,
  buttonClass,
  cx,
  errorMessage,
  formValues,
  toast,
} from "~/components/ui"
import { useCart, useCartReady } from "~/lib/cart"
import { useCopy } from "~/lib/use-copy"
import { cartKey } from "~/lib/cart-cookie"
import { formatMoney } from "~/lib/money"
import { DISCOUNT_NOTES } from "~/lib/pricing"
import { cachedQuote, fetchQuote, type QuoteResult } from "~/lib/quote-cache"
import { getCheckoutInfo, placeOrder } from "~/server/fns/shop"
import type { PaymentMethod } from "~/server/schema"

export const Route = createFileRoute("/checkout")({
  beforeLoad: ({ context }) => {
    if (!context.viewer.user) throw redirect({ to: "/login" })
  },
  loader: () => getCheckoutInfo(),
  // The shop preloads this route while the order bar shows; keep that data so the tap is instant.
  staleTime: 60_000,
  preloadStaleTime: 60_000,
  component: CheckoutPage,
})

function CheckoutPage() {
  const copy = useCopy()
  const info = Route.useLoaderData()
  const router = useRouter()
  const cart = useCart()
  const cartReady = useCartReady()
  // Start from a quote that's already here: the server's (from the cart cookie) or the one the shop
  // fetched ahead of time. Either way, refresh it in the background.
  const serverQuote = info.quote?.key === cartKey(cart.items, cart.code) ? info.quote : null
  const [quote, setQuote] = useState<QuoteResult | null>(() => serverQuote ?? cachedQuote(cart.items, cart.code) ?? null)
  const [loading, setLoading] = useState(() => !serverQuote && !cachedQuote(cart.items, cart.code))
  const [submitting, setSubmitting] = useState(false)
  const firstRun = useRef(true)
  const [codeInput, setCodeInput] = useState(cart.code)
  const [checkingCode, setCheckingCode] = useState(false)
  const [payment, setPayment] = useState<PaymentMethod>("venmo")
  const [accept, setAccept] = useState(false)
  const [saveAddress, setSaveAddress] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  function applyCode() {
    const next = codeInput.trim().toUpperCase()
    if (!next || next === cart.code) return
    setCheckingCode(true)
    cart.setCode(next)
  }

  const key = cartKey(cart.items, cart.code)
  useEffect(() => {
    if (!cartReady || cart.items.length === 0) return
    const id = ++seq.current
    const cached = cachedQuote(cart.items, cart.code)
    if (cached) setQuote(cached)
    else setLoading(true)
    // No delay the first time (or when a code is applied); debounce quantity edits on this page.
    const delay = firstRun.current || checkingCode ? 0 : 250
    firstRun.current = false
    const t = setTimeout(async () => {
      try {
        const res = await fetchQuote(cart.items, cart.code)
        if (id === seq.current) setQuote(res)
      } catch (err) {
        if (id === seq.current) setError(errorMessage(err))
      } finally {
        if (id === seq.current) {
          setLoading(false)
          setCheckingCode(false)
        }
      }
    }, delay)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, cartReady])

  if (cartReady && cart.count === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">{copy["cart.empty"]}</h1>
        <Link to="/" className={buttonClass("primary", "lg", "mt-6")}>
          Browse products
        </Link>
      </div>
    )
  }

  // A quote for an older cart stays on screen (no blank flash) while the new one loads.
  const q = quote?.quote
  const typedCode = codeInput.trim().toUpperCase()
  const p = info.profile

  return (
    <div className="page mx-auto max-w-3xl px-4 pt-6 pb-16 lg:max-w-6xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Review order</h1>
        <Link to="/" className="text-sm text-primary underline">
          Keep shopping
        </Link>
      </div>

      {quote?.problems.length ? (
        <div className="mb-4">
          <Alert tone="warning">{quote.problems.join(" ")}</Alert>
        </div>
      ) : null}

      {/* One column on phones. On wide screens the details go left, and the order and its total go right. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[auto_1fr]">
        <section className="card divide-y divide-border/60 lg:col-start-2 lg:row-start-1 lg:max-h-[25rem] lg:overflow-y-auto">
          {q
            ? q.lines.map((l) => (
                <div key={l.productId} className="flex items-center gap-3 px-3 py-3 sm:px-4">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium leading-snug">{l.name}</div>
                    <div className="text-sm text-muted-foreground">
                      {l.strength} · {formatMoney(l.unitPriceCents)} each
                    </div>
                    <div className="text-sm font-semibold tabular-nums">{formatMoney(l.lineSubtotalCents)}</div>
                  </div>
                  <QtyInput
                    label={`${l.name} ${l.strength}`}
                    value={cart.quantities[l.productId] ?? l.quantity}
                    onChange={(n) => cart.setQuantity(l.productId, n)}
                  />
                </div>
              ))
            : Array.from({ length: Math.max(1, cart.items.length) }, (_, i) => <LineSkeleton key={i} />)}
        </section>

        <form
          className="flex flex-col gap-6 lg:contents"
          onSubmit={async (e) => {
            e.preventDefault()
            if (submitting) return
            setError(null)
            if (!accept) return setError("Please confirm the research-use terms.")
            const v = formValues(e.currentTarget)
            setSubmitting(true)
            try {
              const res = await placeOrder({
                data: {
                  items: cart.items,
                  code: cart.code || null,
                  codeApplied: !!q?.discountCode,
                  paymentMethod: payment,
                  name: v.name,
                  phone: v.phone,
                  address: info.collectAddress
                    ? { line1: v.line1, line2: v.line2, city: v.city, state: v.state, postalCode: v.postalCode }
                    : null,
                  saveAddress,
                  note: v.note,
                  acceptTerms: true,
                },
              })
              if ("error" in res) {
                setSubmitting(false)
                setError(res.error ?? "Couldn't place the order.")
                if ("refresh" in res && res.refresh) {
                  router.invalidate()
                  fetchQuote(cart.items, cart.code).then(setQuote, () => {})
                }
                return
              }
              // The order exists now, so empty the saved cart at once in case the shopper leaves before the
              // confirmation loads. Empty the one on screen after moving there, so this page never flashes
              // "Your cart is empty". The button keeps its spinner until the new page is up.
              cart.clearSaved()
              await router.navigate({ to: "/account/orders/$orderNumber", params: { orderNumber: res.orderNumber }, search: { placed: true } })
              cart.clear()
              toast.success(`Order ${res.orderNumber} placed`)
            } catch (err) {
              setSubmitting(false)
              setError(errorMessage(err))
            }
          }}
        >
          <div className="flex flex-col gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <section className="card flex flex-col gap-4 p-4">
              <h2 className="text-lg font-semibold">Contact{info.collectAddress ? " & shipping" : ""}</h2>
              <div className="grid gap-4 lg:grid-cols-2 lg:gap-3">
                <TextField label="Full name" name="name" defaultValue={p.name} autoComplete="name" required />
                <TextField label="Phone" name="phone" type="tel" defaultValue={p.phone} autoComplete="tel" />
              </div>
              {info.collectAddress ? (
                <>
                  <div className="grid gap-4 lg:grid-cols-[2fr_1fr] lg:gap-3">
                    <TextField label="Street address" name="line1" defaultValue={p.line1} autoComplete="address-line1" required />
                    <TextField label="Apt, suite (optional)" name="line2" defaultValue={p.line2} autoComplete="address-line2" />
                  </div>
                  <div className="grid grid-cols-6 gap-3">
                    <TextField
                      label="City"
                      name="city"
                      defaultValue={p.city}
                      autoComplete="address-level2"
                      required
                      className="col-span-6 sm:col-span-3"
                    />
                    <TextField
                      label="State"
                      name="state"
                      defaultValue={p.state}
                      autoComplete="address-level1"
                      required
                      className="col-span-3 sm:col-span-1"
                    />
                    <TextField
                      label="ZIP"
                      name="postalCode"
                      defaultValue={p.postalCode}
                      autoComplete="postal-code"
                      inputMode="numeric"
                      required
                      className="col-span-3 sm:col-span-2"
                    />
                  </div>
                  <CheckField checked={saveAddress} onCheckedChange={(c) => setSaveAddress(c === true)}>
                    Save this address for next time
                  </CheckField>
                </>
              ) : null}
              <TextAreaField label="Order note (optional)" name="note" rows={2} />
            </section>

            <section className="card flex flex-col gap-4 p-4">
              <h2 className="text-lg font-semibold">Payment</h2>
              <RadioGroup
                aria-label="Payment method"
                value={payment}
                onValueChange={(v) => v && setPayment(v as PaymentMethod)}
                className="grid grid-cols-2 gap-3"
              >
                {(["venmo", "zelle"] as const).map((m) => (
                  <label
                    key={m}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-3xl bg-input/50 px-4 py-3 ring-1 ring-transparent transition-colors has-data-checked:bg-[color-mix(in_oklab,var(--pm)_12%,var(--card))] has-data-checked:ring-(--pm) dark:has-data-checked:bg-[color-mix(in_oklab,var(--pm)_18%,var(--card))]",
                      m === "venmo" ? "[--pm:#008CFF]" : "[--pm:#6C1CD3] dark:[--pm:#B592F5]",
                    )}
                  >
                    <RadioGroupItem
                      value={m}
                      className="data-checked:bg-(--pm) dark:data-checked:bg-(--pm) *:*:bg-white dark:*:*:bg-card"
                    />
                    <PaymentMethodLabel method={m} className="text-lg" />
                  </label>
                ))}
              </RadioGroup>
            </section>
          </div>

          <div className="flex flex-col gap-6 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-2 lg:self-start">
            <section className="card p-4">
              <div className="flex items-end gap-2">
                <TextField
                  label="Discount code"
                  name="code"
                  className="flex-1"
                  value={codeInput}
                  onValueChange={setCodeInput}
                  autoCapitalize="characters"
                  autoComplete="off"
                  disabled={checkingCode}
                  maxLength={64}
                  end={q?.discountCode && typedCode === cart.code && !checkingCode ? <CheckIcon aria-label="Code applied" className="size-5 text-brand-ink" /> : null}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      applyCode()
                    }
                  }}
                />
                {checkingCode ? (
                  <Btn type="button" variant="secondary" className="min-w-28" disabled>
                    <Spinner data-icon="inline-start" />
                    Checking
                  </Btn>
                ) : cart.code && (!typedCode || typedCode === cart.code) ? (
                  <Btn
                    type="button"
                    variant="secondary"
                    className="min-w-28"
                    onClick={() => {
                      setCodeInput("")
                      cart.setCode("")
                    }}
                  >
                    Remove
                  </Btn>
                ) : (
                  <Btn type="button" variant="secondary" className="min-w-28" disabled={!typedCode} onClick={applyCode}>
                    Apply
                  </Btn>
                )}
              </div>
              {cart.code && quote?.codeMessage ? <p className="mt-2 text-sm text-destructive">{quote.codeMessage}</p> : null}
              {cart.code && q?.discountNote ? (
                <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{DISCOUNT_NOTES[q.discountNote]}</p>
              ) : null}
            </section>

            <section className="card p-4">
              <dl className="flex flex-col gap-1.5 text-sm">
                {q && q.listSubtotalCents > q.subtotalCents ? (
                  <Row
                    label="List price"
                    value={<span className="text-muted-foreground line-through">{formatMoney(q.listSubtotalCents)}</span>}
                  />
                ) : null}
                <Row label="Subtotal" value={formatMoney(q?.subtotalCents)} />
                {q?.discountCents ? (
                  <Row
                    label={`Discount (${q.discountCode})`}
                    value={`−${formatMoney(q.discountCents)}`}
                    className="font-medium text-brand-ink"
                  />
                ) : null}
                {quote && quote.shippingMode !== "none" ? (
                  <Row label="Shipping" value={q?.shippingCents ? formatMoney(q.shippingCents) : "Free"} />
                ) : null}
                {q?.taxCents ? <Row label={quote?.taxLabel ?? "Tax"} value={formatMoney(q.taxCents)} /> : null}
                <div className="mt-2 flex items-center justify-between border-t border-border pt-3 text-lg font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{loading && !q ? "…" : formatMoney(q?.totalCents)}</dd>
                </div>
              </dl>
              <div className="mt-4">
                <CheckField checked={accept} onCheckedChange={(c) => setAccept(c === true)}>
                  I confirm these products are for research use only, not for human consumption, and I agree to the{" "}
                  <Link to="/terms" target="_blank" className="text-primary underline">
                    terms
                  </Link>
                  .
                </CheckField>
              </div>
              {error ? (
                <div className="mt-4">
                  <Alert>{error}</Alert>
                </div>
              ) : null}
              <Btn type="submit" variant="accent" size="lg" className="mt-4 w-full" disabled={!q || q.lines.length === 0 || submitting}>
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                {submitting ? "Placing order…" : `Place order · ${formatMoney(q?.totalCents)}`}
              </Btn>
            </section>
          </div>
        </form>
      </div>
    </div>
  )
}

/** Same lines and line heights as a loaded row, so nothing moves when prices arrive. */
function LineSkeleton() {
  const bar = "inline-block h-[0.85em] rounded-full bg-muted align-middle animate-pulse motion-reduce:animate-none"
  return (
    <div aria-hidden="true" className="flex items-center gap-3 px-3 py-3 sm:px-4">
      <div className="min-w-0 flex-1">
        <div className="font-medium leading-snug">
          <span className={cx(bar, "w-28")} />
        </div>
        <div className="text-sm">
          <span className={cx(bar, "w-32")} />
        </div>
        <div className="text-sm">
          <span className={cx(bar, "w-14")} />
        </div>
      </div>
      <div className="h-11 w-[9.5rem] shrink-0 sm:h-10 sm:w-[8.5rem]" />
    </div>
  )
}

function Row({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={`flex items-center justify-between ${className ?? ""}`}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}
