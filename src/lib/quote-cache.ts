import { quoteCartFn } from "~/server/fns/shop"

export type QuoteResult = Awaited<ReturnType<typeof quoteCartFn>>
type Items = Array<{ productId: number; quantity: number }>

// Quotes for the current cart, fetched ahead of time (while shopping) so Review order opens
// with exact totals instead of a loading state. Keyed by the cart's items and discount code.
const results = new Map<string, QuoteResult>()
const pending = new Map<string, Promise<QuoteResult>>()

export function quoteKey(items: Items, code: string | null | undefined) {
  return JSON.stringify([[...items].sort((a, b) => a.productId - b.productId), code || null])
}

export function cachedQuote(items: Items, code: string | null | undefined): QuoteResult | undefined {
  return results.get(quoteKey(items, code))
}

/** Fetch (or join an in-flight fetch of) the quote for this cart, and remember it. */
export function fetchQuote(items: Items, code: string | null | undefined): Promise<QuoteResult> {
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
