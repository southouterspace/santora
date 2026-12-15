// Customer-facing text the admin can change in Admin > Settings > Copy. Stored in D1 settings under
// the "copy" key; anything left blank (or added later) falls back to the default here.
// Placeholders like {orderNumber} are filled in where the text is shown.

export interface CopyField {
  key: string
  label: string
  value: string
  /** Placeholders this text may use. */
  tokens?: readonly string[]
  multiline?: boolean
}

export const COPY_GROUPS = [
  {
    title: "Order status labels",
    fields: [
      { key: "status.awaiting_payment", label: "Awaiting payment", value: "Awaiting payment" },
      { key: "status.paid", label: "Paid", value: "Paid" },
      { key: "status.shipped", label: "Shipped", value: "Shipped" },
      { key: "status.delivered", label: "Delivered", value: "Delivered" },
      { key: "status.cancelled", label: "Cancelled", value: "Cancelled" },
      { key: "status.refunded", label: "Refunded", value: "Refunded" },
    ],
  },
  {
    title: "Order confirmation",
    fields: [
      {
        key: "order.placedAlert",
        label: "Alert above the pay button",
        value: "Thanks! Your order is in. We emailed you a copy. Pay below to get it moving.",
        tokens: ["orderNumber", "total"],
        multiline: true,
      },
      {
        key: "order.zelleLine",
        label: "Zelle instructions",
        value: "Send {total} with Zelle from your bank app to:",
        tokens: ["total", "orderNumber"],
      },
    ],
  },
  {
    title: "Emails",
    fields: [
      { key: "email.placedHeading", label: "Order received heading", value: "Thanks, we got your order" },
      { key: "email.placedBody", label: "Order received line", value: "Order {orderNumber} is waiting for payment.", tokens: ["orderNumber", "total"] },
      { key: "email.paid", label: "Payment received", value: "We received your payment. We'll let you know when it ships.", multiline: true },
      { key: "email.shipped", label: "Shipped", value: "Your order is on the way.", multiline: true },
      { key: "email.delivered", label: "Delivered", value: "Your order was delivered.", multiline: true },
      { key: "email.cancelled", label: "Cancelled", value: "Your order was cancelled. Reply to this email with any questions.", multiline: true },
    ],
  },
  {
    title: "Empty and closed pages",
    fields: [
      { key: "shop.comingSoon", label: "Store closed message", value: "Our ordering site is coming soon." },
      { key: "cart.empty", label: "Empty cart", value: "Your cart is empty" },
      { key: "orders.empty", label: "No orders yet", value: "You haven't placed any orders yet." },
    ],
  },
] as const satisfies ReadonlyArray<{ title: string; fields: readonly CopyField[] }>

type Fields = (typeof COPY_GROUPS)[number]["fields"][number]
export type CopyKey = Fields["key"]
export type SiteCopy = Record<CopyKey, string>

export const DEFAULT_COPY = Object.fromEntries(
  COPY_GROUPS.flatMap((g) => g.fields.map((f) => [f.key, f.value])),
) as SiteCopy

/** Stored copy over the defaults; blank or unknown entries are dropped. */
export function resolveCopy(stored: Partial<Record<string, unknown>> | null | undefined): SiteCopy {
  const out = { ...DEFAULT_COPY }
  for (const key of Object.keys(DEFAULT_COPY) as CopyKey[]) {
    const v = stored?.[key]
    if (typeof v === "string" && v.trim()) out[key] = v
  }
  return out
}

/** Fill {placeholders}; unknown ones are left as typed. */
export function fillCopy(text: string, vars: Partial<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (m, name: string) => vars[name] ?? m)
}
