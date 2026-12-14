import type { StoreSettings } from "./settings"

/** Venmo link that opens the app (on phones) with the amount and note filled in. */
export function venmoLink(handle: string, amountCents: number, note: string): string {
  const params = new URLSearchParams({
    txn: "pay",
    audience: "private",
    recipients: handle.replace(/^@/, ""),
    amount: (amountCents / 100).toFixed(2),
    note,
  })
  return `https://venmo.com/?${params.toString()}`
}

export function venmoProfileLink(handle: string): string {
  return `https://venmo.com/u/${encodeURIComponent(handle.replace(/^@/, ""))}`
}

export function paymentNote(orderNumber: string, storeName: string) {
  return `${storeName} order ${orderNumber}`
}

export function paymentSummary(settings: StoreSettings) {
  const p = settings.payment
  return {
    zelle: [p.zellePhone, p.zelleEmail].filter(Boolean),
    venmo: p.venmoHandle ? `@${p.venmoHandle.replace(/^@/, "")}` : null,
  }
}
