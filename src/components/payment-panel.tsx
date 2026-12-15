import { VenmoLogo, ZelleLogo } from "~/components/payment-logos"
import { useState } from "react"
import { buttonClass } from "~/components/ui"
import { formatMoney } from "~/lib/money"
import { paymentNote, venmoLink } from "~/lib/payment"
import type { StoreSettings } from "~/lib/settings"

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
  method: "venmo" | "zelle" | null
  totalCents: number
  orderNumber: string
  storeName: string
}) {
  const note = paymentNote(orderNumber, storeName)
  const showVenmo = !!payment.venmoHandle && method !== "zelle"
  const showZelle = !!(payment.zellePhone || payment.zelleEmail) && method !== "venmo"
  return (
    <section className="rounded-3xl border border-border bg-muted p-4">
      <h2 className="text-lg font-semibold">Pay {formatMoney(totalCents)}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{payment.instructions}</p>
      <div className="mt-3 flex flex-col gap-2">
        {/* The Venmo button fills in the note itself; only Zelle needs it copied. */}
        {showZelle ? <CopyRow label="Payment note" value={note} /> : null}
        {showVenmo ? (
          // The button opens Venmo with the handle, amount and note filled in, so no copy row.
          <a href={venmoLink(payment.venmoHandle, totalCents, note)} target="_blank" rel="noreferrer" className={buttonClass("primary", "lg", "w-full")}>
            Pay with <VenmoLogo mono className="h-[1.15em]! translate-y-px" />
          </a>
        ) : null}
        {showZelle ? (
          <>
            <p className="mt-1 text-sm text-muted-foreground">
              <ZelleLogo className="mr-1 inline align-[-0.2em]" />
              Zelle: open your bank app, choose Zelle, and send {formatMoney(totalCents)} to:
            </p>
            {payment.zellePhone ? <CopyRow label="Zelle phone" value={payment.zellePhone} /> : null}
            {payment.zelleEmail ? <CopyRow label="Zelle email" value={payment.zelleEmail} /> : null}
          </>
        ) : null}
      </div>
    </section>
  )
}
