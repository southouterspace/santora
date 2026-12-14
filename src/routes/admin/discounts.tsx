import { createFileRoute, useRouter } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import {
  Alert,
  Btn,
  MultiSelectField,
  PageHeader,
  Segmented,
  Sheet,
  SwitchField,
  TextField,
  cx,
  errorMessage,
  formValues,
  toast,
} from "~/components/ui"
import { centsToInput, formatMoney, formatPercent, parseMoney } from "~/lib/money"
import { adminListDiscounts, deleteDiscount, saveDiscount } from "~/server/fns/admin"

export const Route = createFileRoute("/admin/discounts")({
  loader: () => adminListDiscounts(),
  component: DiscountsPage,
})

type Data = Awaited<ReturnType<typeof adminListDiscounts>>
type Code = Data["codes"][number]

function describe(c: Code) {
  if (c.type === "percent") return `${formatPercent(c.value)} off`
  if (c.type === "fixed") return `${formatMoney(c.value)} off`
  return "Free shipping"
}

function codeState(c: Code): { label: string; tone: string } {
  const now = Date.now()
  if (!c.active) return { label: "Off", tone: "bg-muted text-muted-foreground" }
  if (c.expiresAt && c.expiresAt < now) return { label: "Expired", tone: "bg-muted text-muted-foreground" }
  if (c.startsAt && c.startsAt > now) return { label: "Scheduled", tone: "bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300" }
  if (c.maxUses != null && c.uses >= c.maxUses) return { label: "Used up", tone: "bg-muted text-muted-foreground" }
  return { label: "Live", tone: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300" }
}

function DiscountsPage() {
  const data = Route.useLoaderData()
  const router = useRouter()
  const [editing, setEditing] = useState<Code | "new" | null>(null)

  return (
    <div>
      <PageHeader
        title="Discount codes"
        description="Customers enter these at checkout."
        actions={
          <Btn size="sm" onClick={() => setEditing("new")}>
            New code
          </Btn>
        }
      />
      {data.codes.length === 0 ? (
        <div className="card p-8 text-center text-muted-foreground">No codes yet.</div>
      ) : (
        <ul className="card divide-y divide-border/60">
          {data.codes.map((c) => {
            const s = codeState(c)
            return (
              <li key={c.id}>
                <button type="button" onClick={() => setEditing(c)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold">{c.code}</div>
                    <div className="text-sm text-muted-foreground">
                      {describe(c)}
                      {c.minSubtotalCents ? ` · min ${formatMoney(c.minSubtotalCents)}` : ""}
                      {c.stackable ? " · stacks with customer pricing" : ""}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {c.uses}
                      {c.maxUses != null ? `/${c.maxUses}` : ""} uses · {formatMoney(c.discountGivenCents)} given
                      {c.expiresAt ? ` · ends ${new Date(c.expiresAt).toLocaleDateString()}` : ""}
                      {c.customerIds.length ? ` · ${c.customerIds.length} customer${c.customerIds.length === 1 ? "" : "s"} only` : ""}
                      {c.productIds.length ? ` · ${c.productIds.length} product${c.productIds.length === 1 ? "" : "s"}` : ""}
                    </div>
                  </div>
                  <span className={cx("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", s.tone)}>{s.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <DiscountSheet
        code={editing}
        data={data}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          router.invalidate()
        }}
      />
    </div>
  )
}

const toDateInput = (ms: number | null) => (ms ? new Date(ms).toISOString().slice(0, 10) : "")
const fromDateInput = (s: string, endOfDay = false) => (s ? new Date(`${s}T${endOfDay ? "23:59:59" : "00:00:00"}`).getTime() : null)

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => chars[b % chars.length]).join("")
}

function DiscountSheet({ code, data, onClose, onSaved }: { code: Code | "new" | null; data: Data; onClose: () => void; onSaved: () => void }) {
  const c = code && code !== "new" ? code : null
  const [type, setType] = useState<Code["type"]>("percent")
  const [stackable, setStackable] = useState(false)
  const [active, setActive] = useState(true)
  const [productIds, setProductIds] = useState<string[]>([])
  const [customerIds, setCustomerIds] = useState<string[]>([])
  const [codeText, setCodeText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const key = code === "new" ? "new" : (c?.id ?? "none")

  useEffect(() => {
    setType(c?.type ?? "percent")
    setStackable(c?.stackable ?? false)
    setActive(c?.active ?? true)
    setProductIds((c?.productIds ?? []).map(String))
    setCustomerIds(c?.customerIds ?? [])
    setCodeText(c?.code ?? "")
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <Sheet open={code !== null} onOpenChange={(o) => !o && onClose()} title={c ? `Edit ${c.code}` : "New discount code"}>
      <form
        key={key}
        className="flex flex-col gap-4 pb-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          const v = formValues(e.currentTarget)
          const value = type === "fixed" ? (parseMoney(v.value) ?? 0) : type === "percent" ? Number(v.value || 0) : 0
          if (type !== "free_shipping" && !(value > 0)) return setError("Enter how much the code takes off.")
          try {
            const res = await saveDiscount({
              data: {
                id: c?.id,
                code: codeText,
                description: v.description || null,
                type,
                value,
                minSubtotalCents: parseMoney(v.minSubtotal),
                startsAt: fromDateInput(v.startsAt),
                expiresAt: fromDateInput(v.expiresAt, true),
                maxUses: v.maxUses ? Number(v.maxUses) : null,
                maxUsesPerCustomer: v.maxUsesPerCustomer ? Number(v.maxUsesPerCustomer) : null,
                stackable,
                productIds: productIds.map(Number),
                customerIds,
                active,
              },
            })
            if ("error" in res) return setError(res.error ?? "Couldn't save.")
            toast.success("Code saved")
            onSaved()
          } catch (err) {
            setError(errorMessage(err))
          }
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex items-end gap-2">
          <TextField
            label="Code"
            name="code"
            className="flex-1"
            value={codeText}
            onValueChange={(t) => setCodeText(t.toUpperCase())}
            autoCapitalize="characters"
            autoComplete="off"
            required
          />
          <Btn variant="secondary" onClick={() => setCodeText(randomCode())}>
            Generate
          </Btn>
        </div>
        <TextField label="Internal description (optional)" name="description" defaultValue={c?.description ?? ""} placeholder="Holiday promo" />
        <Segmented
          label="Discount type"
          value={type}
          onChange={setType}
          className="w-full"
          options={[
            { value: "percent", label: "% off" },
            { value: "fixed", label: "$ off" },
            { value: "free_shipping", label: "Free shipping" },
          ]}
        />
        {type !== "free_shipping" ? (
          <TextField
            label={type === "percent" ? "Percent off" : "Dollars off"}
            name="value"
            inputMode="decimal"
            defaultValue={c && c.type === type ? (type === "fixed" ? centsToInput(c.value) : String(c.value)) : ""}
            required
          />
        ) : null}
        <TextField label="Minimum order ($, optional)" name="minSubtotal" inputMode="decimal" defaultValue={centsToInput(c?.minSubtotalCents)} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Starts (optional)" name="startsAt" type="date" defaultValue={toDateInput(c?.startsAt ?? null)} />
          <TextField label="Ends (optional)" name="expiresAt" type="date" defaultValue={toDateInput(c?.expiresAt ?? null)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Total uses (optional)" name="maxUses" inputMode="numeric" defaultValue={c?.maxUses?.toString() ?? ""} />
          <TextField label="Uses per customer" name="maxUsesPerCustomer" inputMode="numeric" defaultValue={c?.maxUsesPerCustomer?.toString() ?? ""} placeholder="Unlimited" />
        </div>
        <MultiSelectField
          label="Only for these customers"
          placeholder="Any customer"
          value={customerIds}
          onValueChange={setCustomerIds}
          options={data.customers.map((u) => ({ value: String(u.id), label: u.name || u.email }))}
        />
        <MultiSelectField
          label="Only on these products"
          placeholder="Whole order"
          value={productIds}
          onValueChange={setProductIds}
          options={data.products.map((p) => ({ value: String(p.id), label: `${p.name} ${p.strength}` }))}
        />
        <SwitchField
          label="Stack with customer pricing"
          description={
            stackable
              ? "Takes the code off the customer's special prices."
              : "Works from list prices. The customer pays whichever is lower: their special prices or list minus the code."
          }
          checked={stackable}
          onCheckedChange={setStackable}
        />
        <SwitchField label="Active" checked={active} onCheckedChange={setActive} />
        <Btn type="submit" size="lg">
          Save code
        </Btn>
        {c ? (
          <Btn
            variant="ghost"
            className="text-destructive"
            onClick={async () => {
              if (!window.confirm(`Delete ${c.code}? Past orders keep their discount.`)) return
              await deleteDiscount({ data: { id: c.id } })
              onSaved()
            }}
          >
            Delete code
          </Btn>
        ) : null}
      </form>
    </Sheet>
  )
}
