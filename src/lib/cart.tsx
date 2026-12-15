import { CART_COOKIE, encodeCart, type SavedCart } from "./cart-cookie"
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

type Quantities = Record<number, number>

interface CartState {
  quantities: Quantities
  code: string
  setQuantity: (productId: number, qty: number) => void
  setCode: (code: string) => void
  clear: () => void
  items: Array<{ productId: number; quantity: number }>
  count: number
  /** False until the browser's saved cart is known (only before hydration when there is no cart cookie). */
  ready: boolean
}

const CartContext = createContext<CartState | null>(null)

/** Cart lives in the browser (per signed-in account) until the order is placed. */
export function CartProvider({ userId, initial, children }: { userId: string | null; initial: SavedCart | null; children: ReactNode }) {
  const key = `santora-cart-${userId ?? "guest"}`
  const [quantities, setQuantities] = useState<Quantities>(initial?.quantities ?? {})
  const [code, setCode] = useState(initial?.code ?? "")
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key)
      const parsed = raw ? JSON.parse(raw) : {}
      setQuantities(parsed.quantities ?? {})
      setCode(parsed.code ?? "")
    } catch {
      setQuantities({})
    }
    setLoaded(true)
  }, [key])

  useEffect(() => {
    if (!loaded) return
    localStorage.setItem(key, JSON.stringify({ quantities, code }))
    const empty = Object.keys(quantities).length === 0 && !code
    const secure = location.protocol === "https:" ? "; secure" : ""
    document.cookie = `${CART_COOKIE}=${empty ? "" : encodeCart(userId, { quantities, code })}; path=/; samesite=lax${secure}; max-age=${empty ? 0 : 31_536_000}`
  }, [key, userId, quantities, code, loaded])

  const setQuantity = useCallback((productId: number, qty: number) => {
    setQuantities((q) => {
      const next = { ...q }
      if (qty > 0) next[productId] = Math.min(999, Math.floor(qty))
      else delete next[productId]
      return next
    })
  }, [])

  const clear = useCallback(() => {
    setQuantities({})
    setCode("")
  }, [])

  const value = useMemo<CartState>(() => {
    const items = Object.entries(quantities).map(([id, quantity]) => ({ productId: Number(id), quantity }))
    return {
      quantities,
      code,
      setQuantity,
      setCode,
      clear,
      items,
      count: items.reduce((s, i) => s + i.quantity, 0),
      ready: loaded || initial !== null,
    }
  }, [quantities, code, setQuantity, clear, loaded, initial])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error("useCart must be used inside CartProvider")
  return ctx
}
