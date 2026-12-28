export const ORDER_STATUSES = [
  "draft",
  "awaiting_payment",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

// Which status changes an admin can make. Mirrors the buttons on the admin order page; the server
// checks it so a stale page or a crafted request can't, say, ship a cancelled order.
const NEXT: Partial<Record<OrderStatus, readonly OrderStatus[]>> = {
  awaiting_payment: ["paid", "shipped", "cancelled"],
  paid: ["awaiting_payment", "shipped", "delivered", "cancelled", "refunded"],
  shipped: ["delivered", "cancelled", "refunded"],
  delivered: ["cancelled", "refunded"],
  cancelled: ["awaiting_payment", "refunded"],
  refunded: ["awaiting_payment"],
}

export function canChangeStatus(from: string, to: string): boolean {
  return (NEXT[from as OrderStatus] ?? []).includes(to as OrderStatus)
}
