import { createFileRoute, Link } from "@tanstack/react-router"
import { Input, InputClear, InputGroup } from "@ui-sdk/react/input"
import { useDeferredValue, useMemo, useState } from "react"
import { TrustBadges } from "~/components/badges"
import { QtyInput, buttonClass, cx } from "~/components/ui"
import { useCart } from "~/lib/cart"
import { formatMoney } from "~/lib/money"
import { getCatalog } from "~/server/fns/shop"

export const Route = createFileRoute("/")({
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
      <p className="mt-3 text-gray-600">{viewer.store.tagline}</p>
      <p className="mt-2 text-sm text-gray-500">Sign in to see products and your pricing.</p>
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
        <p className="mt-6 text-sm text-gray-500">Accounts are by invitation. Contact us to request access.</p>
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

  const filtered = useMemo(
    () =>
      products.filter((p) => {
        if (category !== "All" && p.category !== category) return false
        if (!q) return true
        return `${p.name} ${p.strength} ${p.category}`.toLowerCase().includes(q)
      }),
    [products, q, category],
  )

  const total = products.reduce((s, p) => s + (quantities[p.id] ?? 0) * p.priceCents, 0)
  const hasSpecial = products.some((p) => p.priceCents < p.listPriceCents)

  return (
    <div className="mx-auto max-w-3xl px-4 pt-4 pb-28">
      <div className="sticky top-14 z-30 -mx-4 bg-gray-50/95 px-4 pt-2 pb-3 backdrop-blur">
        <InputGroup className="w-full rounded-lg bg-white text-base">
          <Input
            type="search"
            aria-label="Search products"
            placeholder="Search products"
            value={query}
            onValueChange={setQuery}
          />
          <InputClear aria-label="Clear search" className="text-lg text-gray-500">
            ×
          </InputClear>
        </InputGroup>
        <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cx(
                "shrink-0 rounded-full border px-3 py-1.5 text-sm whitespace-nowrap",
                category === c ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-700",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {hasSpecial ? (
        <p className="mb-2 text-sm text-emerald-700">Your account pricing is applied below.</p>
      ) : null}

      {filtered.length === 0 ? (
        <p className="py-12 text-center text-gray-500">No products match “{query}”.</p>
      ) : (
        <ul className="card divide-y divide-gray-100">
          {filtered.map((p) => {
            const qty = quantities[p.id] ?? 0
            return (
              <li key={p.id} className={cx("flex items-center gap-3 px-3 py-3 sm:px-4", qty > 0 && "bg-brand-50/60")}>
                <div className="min-w-0 flex-1">
                  <div className="font-medium leading-snug">{p.name}</div>
                  <div className="text-sm text-gray-500">
                    {p.strength}
                    {p.soldOut ? <span className="ml-2 font-medium text-red-600">Sold out</span> : null}
                    {!p.soldOut && p.stock !== null && p.stock <= 5 ? (
                      <span className="ml-2 text-amber-700">Only {p.stock} left</span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-sm">
                    <span className="font-semibold tabular-nums">{formatMoney(p.priceCents)}</span>
                    {p.priceCents < p.listPriceCents ? (
                      <span className="ml-2 text-gray-400 tabular-nums line-through">{formatMoney(p.listPriceCents)}</span>
                    ) : null}
                  </div>
                </div>
                {canOrder ? (
                  <QtyInput
                    label={`${p.name} ${p.strength}`}
                    value={qty}
                    max={p.stock ?? 999}
                    disabled={p.soldOut}
                    onChange={(n) => setQuantity(p.id, n)}
                  />
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      {!canOrder ? (
        <p className="mt-4 text-center text-sm text-gray-600">
          <Link to="/login" className="text-brand-700 underline">
            Sign in
          </Link>{" "}
          to order and see your pricing.
        </p>
      ) : null}

      {canOrder && count > 0 ? (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white px-4 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <div>
              <div className="text-xs text-gray-500">
                {count} item{count === 1 ? "" : "s"}
              </div>
              <div className="text-xl font-semibold tabular-nums">{formatMoney(total)}</div>
            </div>
            <Link to="/checkout" className={buttonClass("primary", "lg")}>
              Review order
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  )
}
