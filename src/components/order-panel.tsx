import { Link } from "@tanstack/react-router"
import { useRef } from "react"
import { QtyInput, buttonClass } from "~/components/ui"
import type { CartState } from "~/lib/cart"
import { formatMoney } from "~/lib/money"
import type { CatalogProduct } from "~/server/fns/shop"

type PanelProduct = Pick<CatalogProduct, "id" | "name" | "strength" | "priceCents" | "stock">

/** The order so far, beside the product grid on wide screens. Phones get the docked bar instead. */
export function OrderPanel({
  products,
  quantities,
  setQuantity,
  total,
}: Pick<CartState, "quantities" | "setQuantity"> & {
  products: PanelProduct[]
  total: number
}) {
  const ref = useRef<HTMLElement>(null)
  const lines = products.filter((p) => (quantities[p.id] ?? 0) > 0)
  const count = lines.reduce((s, p) => s + quantities[p.id], 0)
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label="Your order"
      // Shorter than the screen by the header above it, so a long order scrolls inside and Review order stays in view.
      className="card sticky top-4 z-20 mt-2 hidden max-h-[calc(100dvh-8rem)] flex-col p-4 outline-none lg:flex"
    >
      <h2 className="font-semibold">Your order</h2>
      {lines.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">Nothing added yet.</p>
      ) : (
        <>
          <ul className="-mx-4 mt-3 flex min-h-0 flex-col gap-3 overflow-y-auto px-4 py-1">
            {lines.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm leading-snug font-medium">{p.name}</div>
                  <div className="text-sm text-muted-foreground tabular-nums">
                    {p.strength ? `${p.strength} · ` : ""}
                    {formatMoney(p.priceCents * quantities[p.id])}
                  </div>
                </div>
                <div className="shrink-0">
                  <QtyInput
                    compact
                    label={`${p.name} ${p.strength} in your order`}
                    value={quantities[p.id]}
                    max={p.stock ?? 999}
                    onChange={(n) => {
                      setQuantity(p.id, n)
                      // The line goes away with its buttons; keep keyboard focus in the panel.
                      if (n === 0) ref.current?.focus({ preventScroll: true })
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="text-sm text-muted-foreground">
              {count} item{count === 1 ? "" : "s"}
            </span>
            <span className="text-xl font-semibold tabular-nums">{formatMoney(total)}</span>
          </div>
          <Link to="/checkout" className={buttonClass("accent", "lg", "mt-3 w-full shrink-0")}>
            Review order
          </Link>
        </>
      )}
    </aside>
  )
}
