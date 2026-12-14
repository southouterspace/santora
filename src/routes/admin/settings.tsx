import { Link, createFileRoute, useRouter } from "@tanstack/react-router"
import { useState, type ReactNode } from "react"
import { Btn, PageHeader, SelectField, SwitchField, TextAreaField, TextField, errorMessage, toast } from "~/components/ui"
import { centsToInput, parseMoney } from "~/lib/money"
import type { ShippingMode, SignupMode, StoreSettings, TrackingProvider } from "~/lib/settings"
import { adminGetSettings, adminSaveSettings } from "~/server/fns/admin"

export const Route = createFileRoute("/admin/settings")({
  loader: () => adminGetSettings(),
  component: SettingsPage,
})

function Card({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="card flex flex-col gap-4 p-4">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}

function SettingsPage() {
  const { flags } = Route.useRouteContext().viewer
  const initial = Route.useLoaderData()
  const router = useRouter()
  const [s, setS] = useState<StoreSettings>(initial)
  const [money, setMoney] = useState({
    flat: centsToInput(initial.shipping.flatCents),
    freeOver: centsToInput(initial.shipping.freeOverCents),
  })
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) => setS((prev) => ({ ...prev, [key]: value }))
  const setIn = <K extends keyof StoreSettings>(key: K, patch: Partial<StoreSettings[K]>) =>
    setS((prev) => ({ ...prev, [key]: { ...(prev[key] as object), ...patch } }))

  async function save() {
    setSaving(true)
    try {
      await adminSaveSettings({
        data: {
          ...s,
          shipping: { ...s.shipping, flatCents: parseMoney(money.flat) ?? 0, freeOverCents: parseMoney(money.freeOver) ?? 0 },
        },
      })
      toast.success("Settings saved")
      router.invalidate()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" description="Undecided items like shipping, tax and inventory can be changed here anytime." />
      <div className="flex flex-col gap-4 pb-24">
        <Card title="Your sign-in" description="Add a passkey or change your password.">
          <Link to="/account" hash="passkeys" className="text-sm font-medium text-primary underline">
            Manage passkeys and password
          </Link>
        </Card>

        <Card title="Store">
          <TextField label="Store name" name="storeName" value={s.storeName} onValueChange={(v) => set("storeName", v)} />
          <TextField label="Tagline" name="tagline" value={s.tagline} onValueChange={(v) => set("tagline", v)} />
          <TextField label="New-order emails go to" name="notifyEmail" type="email" value={s.notifyEmail} onValueChange={(v) => set("notifyEmail", v)} />
          <TextField label="Customer support email" name="supportEmail" type="email" value={s.supportEmail} onValueChange={(v) => set("supportEmail", v)} />
          <TextField label="Time zone (for the dashboard)" name="timezone" value={s.timezone} onValueChange={(v) => set("timezone", v)} description="e.g. America/Chicago" />
        </Card>

        <Card title="Who can sign up">
          {flags.openSignup ? (
          <SelectField<SignupMode>
            label="New accounts"
            value={s.signupMode}
            onValueChange={(v) => set("signupMode", v)}
            options={[
              { value: "invite", label: "Invite only (you create accounts)" },
              { value: "approval", label: "Anyone can sign up, you approve" },
              { value: "open", label: "Anyone can sign up and order" },
            ]}
          />
          ) : (
            <p className="text-sm text-muted-foreground">Invite only. You create customer accounts from Customers.</p>
          )}
          <SwitchField
            label="Show products to visitors who aren't signed in"
            description="They see list prices but must sign in to order."
            checked={s.publicCatalog}
            onCheckedChange={(v) => set("publicCatalog", v)}
          />
        </Card>

        <Card title="Payment" description="Shown to customers after they place an order.">
          <TextField label="Venmo username" name="venmo" value={s.payment.venmoHandle} onValueChange={(v) => setIn("payment", { venmoHandle: v.replace(/^@/, "") })} />
          <TextField label="Zelle phone" name="zellePhone" type="tel" value={s.payment.zellePhone} onValueChange={(v) => setIn("payment", { zellePhone: v })} />
          <TextField label="Zelle email" name="zelleEmail" type="email" value={s.payment.zelleEmail} onValueChange={(v) => setIn("payment", { zelleEmail: v })} />
          <TextAreaField label="Payment instructions" name="instructions" value={s.payment.instructions} onValueChange={(v) => setIn("payment", { instructions: v })} rows={2} />
        </Card>

        <Card title="Shipping">
          <SelectField<ShippingMode>
            label="Shipping charge"
            value={s.shipping.mode}
            onValueChange={(v) => setIn("shipping", { mode: v })}
            options={[
              { value: "none", label: "No shipping charge" },
              { value: "flat", label: "Flat rate" },
              { value: "free_over", label: "Flat rate, free over an amount" },
            ]}
          />
          {s.shipping.mode !== "none" ? (
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Flat rate ($)" name="flat" inputMode="decimal" value={money.flat} onValueChange={(v) => setMoney((m) => ({ ...m, flat: v }))} />
              {s.shipping.mode === "free_over" ? (
                <TextField label="Free over ($)" name="freeOver" inputMode="decimal" value={money.freeOver} onValueChange={(v) => setMoney((m) => ({ ...m, freeOver: v }))} />
              ) : null}
            </div>
          ) : null}
          <SwitchField label="Ask for a shipping address at checkout" checked={s.shipping.collectAddress} onCheckedChange={(v) => setIn("shipping", { collectAddress: v })} />
        </Card>

        <Card title="Sales tax" description="Leave at 0 if you don't collect tax.">
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Tax rate (%)"
              name="taxRate"
              inputMode="decimal"
              value={String(s.tax.ratePercent)}
              onValueChange={(v) => setIn("tax", { ratePercent: Number(v) || 0 })}
            />
            <TextField label="Label" name="taxLabel" value={s.tax.label} onValueChange={(v) => setIn("tax", { label: v })} />
          </div>
        </Card>

        <Card title="Inventory">
          <SwitchField
            label="Track stock"
            description="Set stock on each product. Orders reserve stock; cancelling puts it back."
            checked={s.inventory.track}
            onCheckedChange={(v) => setIn("inventory", { track: v })}
          />
          {s.inventory.track ? (
            <SwitchField label="Hide sold-out products" description="Otherwise they show as sold out." checked={s.inventory.hideSoldOut} onCheckedChange={(v) => setIn("inventory", { hideSoldOut: v })} />
          ) : null}
        </Card>

        {flags.liveTracking ? (
        <Card
          title="Package tracking"
          description="Tracking links work with no service. A tracking service adds live status, ETA, and automatic delivered updates."
        >
          <SelectField<TrackingProvider>
            label="Tracking service"
            value={s.tracking.provider}
            onValueChange={(v) => setIn("tracking", { provider: v })}
            options={[
              { value: "none", label: "None (links only)" },
              { value: "easypost", label: "EasyPost (needs EASYPOST_API_KEY)" },
            ]}
          />
        </Card>
        ) : null}

        <Card title="Compliance">
          <SwitchField label="Age check on first visit" checked={s.compliance.ageGate} onCheckedChange={(v) => setIn("compliance", { ageGate: v })} />
          <TextField
            label="Minimum age"
            name="minAge"
            inputMode="numeric"
            value={String(s.compliance.minAge)}
            onValueChange={(v) => setIn("compliance", { minAge: Number(v) || 18 })}
          />
          <TextAreaField label="Research-use disclaimer" name="disclaimer" value={s.compliance.disclaimer} onValueChange={(v) => setIn("compliance", { disclaimer: v })} rows={4} />
        </Card>
      </div>

      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card px-4 pt-3">
        <div className="mx-auto flex max-w-2xl justify-end">
          <Btn size="lg" className="w-full sm:w-auto" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save settings"}
          </Btn>
        </div>
      </div>
    </div>
  )
}
