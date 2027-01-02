import { CART_COOKIE, encodeCart, type CartItem, type SavedCart } from "./cart-cookie"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react"

type Quantities = SavedCart["quantities"]

export interface CartState extends SavedCart {
  setQuantity: (productId: number, qty: number) => void
  setCode: (code: string) => void
  clear: () => void
  /** Empty the saved copy right away but leave this page as it is; call `clear` once the page has moved on. */
  clearSaved: () => void
  items: CartItem[]
  count: number
}

function readSaved(key: string) {
  const raw = localStorage.getItem(key)
  const parsed = raw ? JSON.parse(raw) : {}
  return { quantities: (parsed.quantities ?? {}) as Quantities, code: (parsed.code ?? "") as string }
}

function save(key: string, userId: string | null, cart: SavedCart) {
  localStorage.setItem(key, JSON.stringify(cart))
  const empty = Object.keys(cart.quantities).length === 0 && !cart.code
  const secure = location.protocol === "https:" ? "; secure" : ""
  document.cookie = `${CART_COOKIE}=${empty ? "" : encodeCart(userId, cart)}; path=/; samesite=lax${secure}; max-age=${empty ? 0 : 31_536_000}`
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
  const received = useRef<string | null>(null)
  const latest = useRef<SavedCart>({ quantities, code })
  useEffect(() => {
    latest.current = { quantities, code }
  }, [quantities, code])
  const [readyStore] = useState<ReadyStore>(() => ({ ready: initial !== null, atRender: initial !== null, listeners: new Set() }))

  useEffect(() => {
    try {
      const saved = readSaved(key)
      // Usually the server already rendered this same cart from its cookie. Keep the current object then: a new
      // one would re-render everything that reads the cart just as the page is becoming interactive.
      setQuantities((q) => (sameQuantities(q, saved.quantities) ? q : saved.quantities))
      setCode(saved.code)
    } catch {
      setQuantities({})
    }
    setLoaded(true)
    readyStore.ready = true
    readyStore.listeners.forEach((notify) => notify())
  }, [key, readyStore])

  useEffect(() => {
    if (!loaded) return
    // A cart that just came from another tab is already saved; writing it back could undo a newer change there.
    const fromOtherTab = JSON.stringify({ quantities, code }) === received.current
    received.current = null
    if (!fromOtherTab) save(key, userId, { quantities, code })
  }, [key, userId, quantities, code, loaded])

  // Follow changes made in other tabs, so an order placed in one doesn't leave its items in the rest. Phones can
  // pause background tabs and drop the event, so check again when the tab comes back.
  useEffect(() => {
    function sync() {
      try {
        const saved = readSaved(key)
        const now = latest.current
        if (sameQuantities(now.quantities, saved.quantities) && now.code === saved.code) return
        received.current = JSON.stringify(saved)
        setQuantities(saved.quantities)
        setCode(saved.code)
      } catch {
        // Unreadable saved cart: keep what's on screen.
      }
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) sync()
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") sync()
    }
    window.addEventListener("storage", onStorage)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("storage", onStorage)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [key])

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

  const clearSaved = useCallback(() => save(key, userId, { quantities: {}, code: "" }), [key, userId])

  const value = useMemo<CartState>(() => {
    const items = Object.entries(quantities).map(([id, quantity]) => ({ productId: Number(id), quantity }))
    return {
      quantities,
      code,
      setQuantity,
      setCode,
      clear,
      clearSaved,
      items,
      count: items.reduce((s, i) => s + i.quantity, 0),
    }
  }, [quantities, code, setQuantity, clear, clearSaved])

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
