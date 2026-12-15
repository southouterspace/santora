import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { ChevronDownIcon, SearchIcon, XIcon } from "lucide-react"
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { TrustBadges } from "~/components/badges"
import { DockedSheet, QtyInput, buttonClass, cx, onRadioGroupKeyDown } from "~/components/ui"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group"
import { useCart } from "~/lib/cart"
import { fetchQuote } from "~/lib/quote-cache"
import { formatMoney } from "~/lib/money"
import { groupVariants } from "~/lib/variants"
import { getCatalog } from "~/server/fns/shop"

export const Route = createFileRoute("/")({
  // Signed-out visitors go straight to sign-in, unless the shop is open and set to show
  // products to visitors (Settings, "Show products to visitors who aren't signed in").
  beforeLoad: ({ context }) => {
    const { user, flags, store } = context.viewer
    if (!user && !(flags.storefront && store.publicCatalog)) throw redirect({ to: "/login" })
  },
  loader: () => getCatalog(),
  component: Home,
})

function Home() {
  const catalog = Route.useLoaderData()
  return (
    <>
      {catalog.visible ? <Catalog /> : <Landing />}
      <TrustBadges />
    </>
  )
}

function Landing() {
  const { viewer } = Route.useRouteContext()
  return (
    <section className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center sm:py-24">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{viewer.store.storeName}</h1>
      <p className="mt-3 text-muted-foreground">{viewer.store.tagline}</p>
      <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Link to="/login" className={buttonClass("primary", "lg", "w-full sm:w-48")}>
          Sign in
        </Link>
        {viewer.store.signupMode !== "invite" ? (
          <Link to="/signup" className={buttonClass("secondary", "lg", "w-full sm:w-48")}>
            Create account
          </Link>
        ) : null}
      </div>
      {viewer.store.signupMode === "invite" ? (
        <p className="mt-6 text-sm text-muted-foreground">Accounts are by invitation. Contact us to request access.</p>
      ) : null}
    </section>
  )
}

function Catalog() {
  const catalog = Route.useLoaderData()
  const products = catalog.visible ? catalog.products : []
  const canOrder = catalog.visible && catalog.canOrder
  const { quantities, setQuantity, count } = useCart()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<string>("All")
  const q = useDeferredValue(query.trim().toLowerCase())

  const categories = useMemo(() => ["All", ...new Set(products.map((p) => p.category))], [products])

  const groups = useMemo(() => groupVariants(products), [products])
  const filtered = useMemo(
    () =>
      groups.filter((g) => {
        if (category !== "All" && g.category !== category) return false
        if (!q) return true
        return `${g.name} ${g.category} ${g.variants.map((v) => v.strength).join(" ")}`.toLowerCase().includes(q)
      }),
    [groups, q, category],
  )

  const total = products.reduce((s, p) => s + (quantities[p.id] ?? 0) * p.priceCents, 0)
  const barOpen = canOrder && count > 0
  // Get Review order ready while shopping: its route data and code, plus the exact quote.
  const router = useRouter()
  const { items, code } = useCart()
  const itemsKey = JSON.stringify(items)
  useEffect(() => {
    if (!barOpen) return
    router.preloadRoute({ to: "/checkout" }).catch(() => {})
    const t = setTimeout(() => fetchQuote(items, code).catch(() => {}), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barOpen, itemsKey, code])
  // Keep the last totals on the bar while it slides away after the cart empties.
  const lastShown = useRef({ count, total })
  if (barOpen) lastShown.current = { count, total }
  const shown = barOpen ? { count, total } : lastShown.current

  return (
    <div className="page mx-auto max-w-3xl px-4 pt-4 pb-28">
      <div className="sticky top-0 z-30 -mx-4 bg-background px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-3">
        <div aria-hidden="true" className="page-fade-t" />
        <InputGroup className="h-11 w-full bg-card shadow-sm ring-1 ring-foreground/5">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search products"
            placeholder="Search products"
            value={query}
            onValueChange={setQuery}
            className="text-base [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-sm" aria-label="Clear search" onClick={() => setQuery("")}>
                <XIcon />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
        <div
          role="radiogroup"
          aria-label="Category"
          onKeyDown={onRadioGroupKeyDown}
          className="scroll-fade-x -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
        >
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              tabIndex={category === c ? 0 : -1}
              onClick={() => setCategory(c)}
              className={cx(
                "shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap",
                category === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {filtered.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">No products match “{query}”.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {filtered.map((g) => (
              <ProductCard key={g.key} group={g} canOrder={canOrder} quantities={quantities} setQuantity={setQuantity} />
            ))}
          </ul>
        )}
      </div>

      {!canOrder ? (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          <Link to="/login" className="text-primary underline">
            Sign in
          </Link>{" "}
          to order and see your pricing.
        </p>
      ) : null}

      {!(canOrder && count > 0) ? <div aria-hidden="true" className="page-fade-b fixed inset-x-0 bottom-0 z-20" /> : null}

      <DockedSheet open={barOpen} label="Your order">
        {/* Sits above the bar's 1px top border (bottom-full alone would cover it). */}
        <div aria-hidden="true" className="page-fade-b absolute inset-x-0 bottom-[calc(100%+1px)]" />
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-muted-foreground">
              {shown.count} item{shown.count === 1 ? "" : "s"}
            </div>
            <div className="text-xl font-semibold tabular-nums">{formatMoney(shown.total)}</div>
          </div>
          <Link to="/checkout" className={buttonClass("accent", "lg")}>
            Review order
          </Link>
        </div>
      </DockedSheet>
    </div>
  )
}

type CatalogProduct = Extract<ReturnType<typeof Route.useLoaderData>, { visible: true }>["products"][number]

function ProductCard({
  group,
  canOrder,
  quantities,
  setQuantity,
}: {
  group: ReturnType<typeof groupVariants<CatalogProduct>>[number]
  canOrder: boolean
  quantities: Record<number, number>
  setQuantity: (id: number, n: number) => void
}) {
  const variants = group.variants
  // Until the shopper taps an option, show the first one in their order (the cart can load after mount).
  const [picked, setPicked] = useState<number | null>(null)
  const p = variants.find((v) => v.id === picked) ?? variants.find((v) => (quantities[v.id] ?? 0) > 0) ?? variants[0]
  const qty = quantities[p.id] ?? 0
  const inCart = variants.filter((v) => (quantities[v.id] ?? 0) > 0)
  // Show the option chips whenever there's a named option, even if it's the only one.
  const showOptions = variants.length > 1 || Boolean(variants[0].strength)
  const [open, setOpen] = useState(false)
  const descId = `desc-${group.key}`

  return (
    <li className="card p-4">
      {group.description ? (
        <>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={descId}
            onClick={() => setOpen((o) => !o)}
            className="-mx-1 flex max-w-full items-center gap-1 rounded-md px-1 text-left font-medium leading-snug outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="min-w-0">{group.name}</span>
            <ChevronDownIcon
              aria-hidden
              className={cx("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")}
            />
          </button>
          <div
            id={descId}
            className={cx(
              "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
              open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
            )}
            inert={!open}
          >
            <div className="min-h-0 overflow-hidden">
              <p className="pt-0.5 text-xs text-muted-foreground">{group.description}</p>
            </div>
          </div>
        </>
      ) : (
        <div className="font-medium leading-snug">{group.name}</div>
      )}
      {showOptions ? (
        <div className="mt-2">
          <div id={`opt-${group.key}`} className="mb-1 text-xs font-medium text-muted-foreground">
            {group.optionLabel}
          </div>
          <div role="radiogroup" aria-labelledby={`opt-${group.key}`} onKeyDown={onRadioGroupKeyDown} className="flex flex-wrap gap-2">
            {variants.map((v) => {
              const n = quantities[v.id] ?? 0
              const active = v.id === p.id
              return (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  aria-label={`${group.name} ${v.strength}`}
                  onClick={() => setPicked(v.id)}
                  className={cx(
                    "relative h-10 min-w-14 rounded-3xl border px-3 text-sm font-medium tabular-nums",
                    active
                      ? n > 0
                        ? // Viewed and in the order: accent fill
                          "border-brand bg-brand text-brand-foreground"
                        : // Viewed, not in the order: default fill
                          "border-primary bg-primary text-primary-foreground"
                      : n > 0
                        ? // In the order: accent secondary (tinted)
                          "border-transparent bg-brand-soft text-brand-ink"
                        : "border-border bg-card text-foreground",
                    v.soldOut && !active && "text-muted-foreground line-through",
                  )}
                >
                  {v.strength || "Default"}
                  {n > 0 ? (
                    <span
                      className={cx(
                        "absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full text-[11px] font-semibold",
                        "bg-brand text-brand-foreground ring-2 ring-card",
                      )}
                    >
                      {n}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="text-sm">
          <span className="font-semibold tabular-nums">{formatMoney(p.priceCents)}</span>
          {p.priceCents < p.listPriceCents ? (
            <span className="ml-2 text-muted-foreground tabular-nums line-through">{formatMoney(p.listPriceCents)}</span>
          ) : null}
          {p.soldOut ? <span className="ml-2 font-medium text-destructive">Sold out</span> : null}
          {!p.soldOut && p.stock !== null && p.stock <= 5 ? (
            <span className="ml-2 text-amber-700 dark:text-amber-300">Only {p.stock} left</span>
          ) : null}
        </div>
        {canOrder ? (
          <QtyInput
            label={`${group.name} ${p.strength}`}
            value={qty}
            max={p.stock ?? 999}
            disabled={p.soldOut}
            onChange={(n) => setQuantity(p.id, n)}
          />
        ) : null}
      </div>
    </li>
  )
}
