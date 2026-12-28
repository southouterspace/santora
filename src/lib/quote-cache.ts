import { cartKey, type CartItem } from "~/lib/cart-cookie"
import { quoteCartFn } from "~/server/fns/shop"

export type QuoteResult = Awaited<ReturnType<typeof quoteCartFn>>

// Quotes for the current cart, fetched ahead of time (while shopping) so Review order opens
// with exact totals instead of a loading state. Keyed by the cart's items and discount code.
const results = new Map<string, QuoteResult>()
const pending = new Map<string, Promise<QuoteResult>>()

export function quoteKey(items: CartItem[], code: string | null | undefined) {
  return cartKey(items, code ?? null)
}

export function cachedQuote(items: CartItem[], code: string | null | undefined): QuoteResult | undefined {
  return results.get(quoteKey(items, code))
}

/** Fetch (or join an in-flight fetch of) the quote for this cart, and remember it. */
export function fetchQuote(items: CartItem[], code: string | null | undefined): Promise<QuoteResult> {
  const key = quoteKey(items, code)
  const inflight = pending.get(key)
  if (inflight) return inflight
  const p = quoteCartFn({ data: { items, code: code || null } })
    .then((res) => {
      if (results.size > 20) results.clear()
      results.set(key, res)
      return res
    })
    .finally(() => pending.delete(key))
  pending.set(key, p)
  return p
}
