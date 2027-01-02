import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { ChevronDownIcon, SearchIcon, XIcon } from "lucide-react"
import { memo, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { TrustBadges } from "~/components/badges"
import { Bottle } from "~/components/bottle"
import { OrderPanel } from "~/components/order-panel"
import { DockedSheet, QtyInput, buttonClass, cx, onRadioGroupKeyDown } from "~/components/ui"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group"
import { useCart, type CartState } from "~/lib/cart"
import { fetchQuote } from "~/lib/quote-cache"
import { formatMoney } from "~/lib/money"
import { bottleKind, groupVariants, type Grouped } from "~/lib/variants"
import { getCatalog, type CatalogProduct } from "~/server/fns/shop"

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
  const { viewer } = Route.useRouteContext()
  const products = catalog.visible ? catalog.products : []
  const canOrder = catalog.visible && catalog.canOrder
  const { quantities, setQuantity, count } = useCart()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<string>("All")
  const q = useDeferredValue(query.trim().toLowerCase())

  const groups = useMemo(() => groupVariants(products), [products])
  const categories = useMemo(() => {
    const counts = new Map<string, number>([["All", groups.length]])
    for (const g of groups) counts.set(g.category, (counts.get(g.category) ?? 0) + 1)
    return [...counts].map(([name, count]) => ({ name, count }))
  }, [groups])
  function pickCategory(name: string) {
    setCategory(name)
    // The desktop list stays on screen while scrolling, so start the new category from its top.
    if (window.matchMedia("(min-width: 64rem)").matches) window.scrollTo({ top: 0 })
  }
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
    <div
      className={cx(
        "mx-auto max-w-3xl px-4 pt-4 pb-28 lg:grid lg:max-w-[84rem] lg:items-start lg:gap-8 lg:px-8 lg:pb-16",
        canOrder ? "lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[13rem_minmax(0,1fr)_20rem]" : "xl:grid-cols-[13rem_minmax(0,1fr)]",
      )}
    >
      <CategoryList categories={categories} value={category} onChange={pickCategory} />
      <div className="page min-w-0">
        {/* On desktop the extra top padding stops the search field level with the order panel and category list (top-4).
            The bar is wider than the cards so their borders and shadows don't show beside it.
            The field is as tall as a category button, with the same gap below it as between those buttons. */}
        <div className="sticky top-0 z-30 -mx-4 bg-background px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-3 lg:-mt-2 lg:pt-4 lg:pb-2">
          <div aria-hidden="true" className="page-fade-t" />
          <InputGroup className="h-11 w-full lg:h-9 bg-card shadow-sm ring-1 ring-foreground/5">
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
          <CategoryChips categories={categories} value={category} onChange={pickCategory} />
        </div>

        <div className="flex flex-col gap-2 lg:mt-0!">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-muted-foreground">No products match “{query}”.</p>
          ) : (
            <ul className="grid gap-3">
              {filtered.map((g) => (
                <ProductCard
                  key={g.key}
                  group={g}
                  picture={viewer.flags.productImages}
                  canOrder={canOrder}
                  quantities={quantities}
                  setQuantity={setQuantity}
                />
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
      </div>

      {canOrder ? <OrderPanel products={products} quantities={quantities} setQuantity={setQuantity} total={total} /> : null}

      <div aria-hidden="true" className={cx("page-fade-b fixed inset-x-0 bottom-0 z-20", barOpen && "max-lg:hidden")} />

      {/* Phones and tablets; wide screens have the order panel instead. */}
      <div className="lg:hidden">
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
    </div>
  )
}

interface CategoryProps {
  categories: Array<{ name: string; count: number }>
  value: string
  onChange: (name: string) => void
}

/** Category filter as chips: one scrolling row on phones, wrapped so every one shows on desktop. */
function CategoryChips({ categories, value, onChange }: CategoryProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Category"
      onKeyDown={onRadioGroupKeyDown}
      className="max-lg:scroll-fade-x -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:pb-0 lg:flex-wrap lg:overflow-visible lg:px-0 xl:hidden"
    >
      {categories.map(({ name }) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={value === name}
          tabIndex={value === name ? 0 : -1}
          onClick={() => onChange(name)}
          className={cx(
            "shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap",
            value === name ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
          )}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

/** The same filter as a side list with product counts, on screens wide enough to spare the column. */
function CategoryList({ categories, value, onChange }: CategoryProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Category"
      onKeyDown={onRadioGroupKeyDown}
      className="sticky top-4 mt-2 hidden flex-col gap-2 xl:flex"
    >
      {categories.map(({ name, count }) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={value === name}
          aria-label={name}
          tabIndex={value === name ? 0 : -1}
          onClick={() => onChange(name)}
          className={cx(
            "flex justify-between gap-2 rounded-2xl px-3 py-2 text-left text-sm",
            value === name ? "bg-muted font-semibold" : "text-muted-foreground hover:bg-muted/60",
          )}
        >
          <span>{name}</span>
          <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
        </button>
      ))}
    </div>
  )
}

interface ProductCardProps extends Pick<CartState, "quantities" | "setQuantity"> {
  group: Grouped<CatalogProduct>
  picture: boolean
  canOrder: boolean
}

/**
 * Two things keep a long product list fast. The memo ignores cart changes that don't touch this product, so a
 * tap re-renders one card instead of all of them. The Suspense boundary (nothing in it suspends) lets React make
 * the cards interactive one at a time after load, yielding to taps in between; it has to sit inside the memo,
 * because a parent re-render would otherwise restart that work for every card.
 */
const ProductCard = memo(
  function ProductCard(props: ProductCardProps) {
    return (
      <Suspense>
        <ProductCardBody {...props} />
      </Suspense>
    )
  },
  (a, b) =>
    a.group === b.group &&
    a.picture === b.picture &&
    a.canOrder === b.canOrder &&
    a.setQuantity === b.setQuantity &&
    a.group.variants.every((v) => a.quantities[v.id] === b.quantities[v.id]),
)

function ProductCardBody({ group, picture, canOrder, quantities, setQuantity }: ProductCardProps) {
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
  // Desktop swaps Add and the stepper, which removes the button that was just pressed: move focus to its replacement.
  const addRef = useRef<HTMLButtonElement>(null)
  const stepperRef = useRef<HTMLDivElement>(null)
  const refocus = useRef(false)
  useEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    if (qty > 0) stepperRef.current?.querySelector<HTMLElement>("button:last-of-type")?.focus()
    else addRef.current?.focus()
  }, [qty])

  return (
    <li className={cx("card flex p-4", picture ? "shop-card gap-4" : "flex-col")}>
      {picture ? (
        // A fixed column keeps the text lined up from card to card, whatever the bottle's width.
        <div className="flex w-18 shrink-0 justify-center self-center">
          <Bottle kind={bottleKind(group.name, variants.map((v) => v.strength))} strength={p.strength} />
        </div>
      ) : null}
      {/* Phones stack name, options, then price and stepper. Desktop is two rows: name and price, options and Add. */}
      <div className="flex min-w-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:content-center lg:gap-x-6">
        {group.description ? (
          <>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={descId}
              onClick={() => setOpen((o) => !o)}
              className="-mx-1 flex max-w-full items-center lg:justify-self-start gap-1 rounded-md px-1 text-left font-medium leading-snug outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                "grid lg:col-start-1 transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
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
          <div className="mt-2 lg:col-start-1 lg:row-start-3 lg:mt-3">
            <div
              role="radiogroup"
              aria-label={`${group.name} ${group.optionLabel.toLowerCase()}`}
              onKeyDown={onRadioGroupKeyDown}
              className="flex flex-wrap gap-2"
            >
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
                      "relative h-10 min-w-14 rounded-3xl border px-3 text-sm font-medium tabular-nums lg:h-9",
                      active
                        ? n > 0
                          ? // Viewed and in the order: accent fill
                            "border-brand bg-brand text-brand-foreground"
                          : // Viewed, not in the order: default fill. On desktop an only option is gray,
                            // or most cards would carry a solid black chip with nothing to choose.
                            cx(
                              "border-primary bg-primary text-primary-foreground",
                              variants.length === 1 && "lg:border-transparent lg:bg-muted lg:text-foreground",
                            )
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
        <div className="mt-auto flex items-center justify-between gap-3 pt-2 lg:contents">
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm lg:col-start-2 lg:row-start-1 lg:flex-row-reverse lg:flex-nowrap lg:whitespace-nowrap">
            <span className="font-semibold tabular-nums lg:text-base">{formatMoney(p.priceCents)}</span>
            {p.priceCents < p.listPriceCents ? (
              <span className="text-muted-foreground tabular-nums line-through">{formatMoney(p.listPriceCents)}</span>
            ) : null}
            {p.soldOut ? <span className="font-medium text-destructive">Sold out</span> : null}
            {!p.soldOut && p.stock !== null && p.stock <= 5 ? (
              <span className="text-amber-700 dark:text-amber-300">Only {p.stock} left</span>
            ) : null}
          </div>
          {canOrder ? (
            <div className="shrink-0 lg:col-start-2 lg:row-start-3 lg:mt-3 lg:flex lg:h-9 lg:items-center lg:self-end lg:justify-self-end">
              {qty === 0 ? (
                <button
                  ref={addRef}
                  type="button"
                  aria-label={`Add ${group.name} ${p.strength}`}
                  disabled={p.soldOut}
                  onClick={() => {
                    refocus.current = true
                    setQuantity(p.id, 1)
                  }}
                  className="h-9 rounded-full border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50 max-lg:hidden"
                >
                  Add
                </button>
              ) : null}
              <div ref={stepperRef} className={cx(qty === 0 && "lg:hidden")}>
                <QtyInput
                  compact
                  label={`${group.name} ${p.strength}`}
                  value={qty}
                  max={p.stock ?? 999}
                  disabled={p.soldOut}
                  onChange={(n) => {
                    if (n === 0) refocus.current = true
                    setQuantity(p.id, n)
                  }}
                />
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  )
}
