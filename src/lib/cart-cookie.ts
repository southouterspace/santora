// The cart lives in localStorage, and a copy rides along in a cookie so the server can render the
// shop and checkout with the real cart on first paint (no "cart is empty" flash, no jump when the
// browser's copy loads).

export const CART_COOKIE = "santora_cart"

export interface CartItem {
  productId: number
  quantity: number
}

export interface SavedCart {
  /** Quantity by product id. */
  quantities: Record<number, number>
  code: string
}

export function encodeCart(userId: string | null, cart: SavedCart): string {
  return encodeURIComponent(JSON.stringify({ u: userId ?? "guest", q: cart.quantities, c: cart.code }))
}

/** The cookie's cart if it belongs to this user and looks sane, else null. */
export function decodeCart(raw: string | undefined, userId: string | null): SavedCart | null {
  if (!raw || raw.length > 4000) return null
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as { u?: unknown; q?: unknown; c?: unknown }
    if (v.u !== (userId ?? "guest") || typeof v.q !== "object" || v.q === null) return null
    const quantities: SavedCart["quantities"] = {}
    for (const [id, n] of Object.entries(v.q)) {
      const qty = Number(n)
      if (Number.isInteger(Number(id)) && Number.isInteger(qty) && qty > 0 && qty <= 999) quantities[Number(id)] = qty
    }
    return { quantities, code: typeof v.c === "string" ? v.c.slice(0, 64) : "" }
  } catch {
    return null
  }
}

/** Identifies a cart's contents, so checkout can tell whether a quote is still current. */
export function cartKey(items: CartItem[], code: string | null) {
  return JSON.stringify([[...items].sort((a, b) => a.productId - b.productId), code || null])
}
