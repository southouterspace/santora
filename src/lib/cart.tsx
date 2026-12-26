import { CART_COOKIE, encodeCart, type SavedCart } from "./cart-cookie"
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react"

type Quantities = Record<number, number>

interface CartState {
  quantities: Quantities
  code: string
  setQuantity: (productId: number, qty: number) => void
  setCode: (code: string) => void
  clear: () => void
  items: Array<{ productId: number; quantity: number }>
  count: number
}

function sameQuantities(a: Quantities, b: Quantities) {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => a[Number(k)] === b[Number(k)])
}

const CartContext = createContext<CartState | null>(null)
// A small store, not a plain value: it always flips once on load, and changing a context value while the page is
// still hydrating makes React hydrate everything under the provider in one long task (0.7 s for the shop on a phone).
interface ReadyStore {
  ready: boolean
  /** What the server rendered with; hydration has to start from the same answer. */
  atRender: boolean
  listeners: Set<() => void>
}
const CartReadyContext = createContext<ReadyStore>({ ready: false, atRender: false, listeners: new Set() })

/** Cart lives in the browser (per signed-in account) until the order is placed. */
export function CartProvider({ userId, initial, children }: { userId: string | null; initial: SavedCart | null; children: ReactNode }) {
  const key = `santora-cart-${userId ?? "guest"}`
  const [quantities, setQuantities] = useState<Quantities>(initial?.quantities ?? {})
  const [code, setCode] = useState(initial?.code ?? "")
  const [loaded, setLoaded] = useState(false)
  const [readyStore] = useState<ReadyStore>(() => ({ ready: initial !== null, atRender: initial !== null, listeners: new Set() }))

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key)
      const parsed = raw ? JSON.parse(raw) : {}
      const saved: Quantities = parsed.quantities ?? {}
      // Usually the server already rendered this same cart from its cookie. Keep the current object then: a new
      // one would re-render everything that reads the cart just as the page is becoming interactive.
      setQuantities((q) => (sameQuantities(q, saved) ? q : saved))
      setCode(parsed.code ?? "")
    } catch {
      setQuantities({})
    }
    setLoaded(true)
    readyStore.ready = true
    readyStore.listeners.forEach((notify) => notify())
  }, [key, readyStore])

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
    }
  }, [quantities, code, setQuantity, clear])

  return (
    <CartReadyContext.Provider value={readyStore}>
      <CartContext.Provider value={value}>{children}</CartContext.Provider>
    </CartReadyContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error("useCart must be used inside CartProvider")
  return ctx
}

/** False until the browser's saved cart is known (only before hydration when there is no cart cookie). */
export function useCartReady() {
  const store = useContext(CartReadyContext)
  return useSyncExternalStore(
    (notify) => {
      store.listeners.add(notify)
      return () => store.listeners.delete(notify)
    },
    () => store.ready,
    () => store.atRender,
  )
}
