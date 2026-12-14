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
}

const CartContext = createContext<CartState | null>(null)

/** Cart lives in the browser (per signed-in account) until the order is placed. */
export function CartProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const key = `santora-cart-${userId ?? "guest"}`
  const [quantities, setQuantities] = useState<Quantities>({})
  const [code, setCode] = useState("")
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
    if (loaded) localStorage.setItem(key, JSON.stringify({ quantities, code }))
  }, [key, quantities, code, loaded])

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

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error("useCart must be used inside CartProvider")
  return ctx
}
