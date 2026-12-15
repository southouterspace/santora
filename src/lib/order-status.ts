// Which status changes an admin can make. Mirrors the buttons on the admin order page; the server
// checks it so a stale page or a crafted request can't, say, ship a cancelled order.
import type { ORDER_STATUSES } from "~/server/schema"

type Status = (typeof ORDER_STATUSES)[number]

const NEXT: Partial<Record<Status, readonly Status[]>> = {
  awaiting_payment: ["paid", "shipped", "cancelled"],
  paid: ["awaiting_payment", "shipped", "delivered", "cancelled", "refunded"],
  shipped: ["delivered", "cancelled", "refunded"],
  delivered: ["cancelled", "refunded"],
  cancelled: ["awaiting_payment", "refunded"],
  refunded: ["awaiting_payment"],
}

export function canChangeStatus(from: string, to: string): boolean {
  return (NEXT[from as Status] ?? []).includes(to as Status)
}
