import { VenmoLogo, ZelleLogo } from "~/components/payment-logos"
import { useState } from "react"
import { buttonClass } from "~/components/ui"
import { formatMoney } from "~/lib/money"
import { paymentNote, venmoLink } from "~/lib/payment"
import type { StoreSettings } from "~/lib/settings"
import { fillCopy } from "~/lib/copy"
import { useCopy } from "~/lib/use-copy"
import type { PaymentMethod } from "~/server/schema"

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex items-center justify-between gap-3 rounded-3xl bg-card px-3 py-2">
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate font-medium">{value}</div>
      </div>
      <button
        type="button"
        className={buttonClass("secondary", "sm")}
        onClick={async () => {
          await navigator.clipboard?.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  )
}

export function PaymentPanel({
  payment,
  method,
  totalCents,
  orderNumber,
  storeName,
}: {
  payment: StoreSettings["payment"]
  method: PaymentMethod | null
  totalCents: number
  orderNumber: string
  storeName: string
}) {
  const copy = useCopy()
  const note = paymentNote(orderNumber, storeName)
  const showVenmo = !!payment.venmoHandle && method !== "zelle"
  const showZelle = !!(payment.zellePhone || payment.zelleEmail) && method !== "venmo"
  // Minimal: Venmo is just its button (it opens Venmo with the handle, amount and note filled in).
  // Zelle has no link, so it shows where to send and copy buttons, without a wrapping card.
  return (
    <div className="flex flex-col gap-2">
      {showVenmo ? (
        <a href={venmoLink(payment.venmoHandle, totalCents, note)} target="_blank" rel="noreferrer" className={buttonClass("primary", "lg", "w-full")}>
          Pay with <VenmoLogo mono className="h-[1.15em]! translate-y-px" />
        </a>
      ) : null}
      {showZelle ? (
        <>
          <p className="text-sm text-muted-foreground">
            <ZelleLogo className="mr-1 inline align-[-0.2em]" />
            {fillCopy(copy["order.zelleLine"], { total: formatMoney(totalCents), orderNumber })}
          </p>
          {payment.zellePhone ? <CopyRow label="Zelle phone" value={payment.zellePhone} /> : null}
          {payment.zelleEmail ? <CopyRow label="Zelle email" value={payment.zelleEmail} /> : null}
          <CopyRow label="Payment note" value={note} />
        </>
      ) : null}
    </div>
  )
}
