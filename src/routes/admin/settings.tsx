import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router"
import { useState, type ReactNode } from "react"
import { BottomBar, Btn, PageHeader, SelectField, SwitchField, TextAreaField, TextField, errorMessage, toast } from "~/components/ui"
import { centsToInput, parseMoney } from "~/lib/money"
import { Spinner } from "~/components/ui/spinner"
import type { ShippingMode, SignupMode, StoreSettings, TrackingProvider } from "~/lib/settings"
import { disconnectChatGpt, getChatGptConnection } from "~/server/fns/connect"
import { adminGetSettings, adminSaveSettings } from "~/server/fns/admin"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs"
import { COPY_GROUPS, DEFAULT_COPY, type CopyField, type CopyKey } from "~/lib/copy"
import { oneOf, searchParams } from "~/lib/search"

const TABS = ["general", "copy"] as const

export const Route = createFileRoute("/admin/settings")({
  validateSearch: searchParams({ tab: oneOf(TABS) }),
  loader: async () => {
    const [settings, chatgpt] = await Promise.all([adminGetSettings(), getChatGptConnection()])
    return { settings, chatgpt }
  },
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

function textFields(s: StoreSettings) {
  return {
    flat: centsToInput(s.shipping.flatCents),
    freeOver: centsToInput(s.shipping.freeOverCents),
    taxRate: String(s.tax.ratePercent),
    minAge: String(s.compliance.minAge),
  }
}

function SettingsPage() {
  const { flags } = Route.useRouteContext().viewer
  const { settings: initial, chatgpt } = Route.useLoaderData()
  const router = useRouter()
  const navigate = useNavigate({ from: Route.fullPath })
  const tab = Route.useSearch().tab ?? "general"
  const [s, setS] = useState<StoreSettings>(initial)
  // Number fields keep the text as typed ("8.", "") and are parsed on save, so typing never snaps back.
  const [text, setText] = useState(() => textFields(initial))
  const setTextField = (key: keyof typeof text) => (v: string) => setText((t) => ({ ...t, [key]: v }))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(() => JSON.stringify([initial, textFields(initial)]))
  const dirty = JSON.stringify([s, text]) !== saved

  const set = <K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) => setS((prev) => ({ ...prev, [key]: value }))
  const setIn = <K extends keyof StoreSettings>(key: K, patch: Partial<StoreSettings[K]>) =>
    setS((prev) => ({ ...prev, [key]: { ...(prev[key] as object), ...patch } }))

  async function save() {
    setSaving(true)
    try {
      const next: StoreSettings = {
        ...s,
        shipping: { ...s.shipping, flatCents: parseMoney(text.flat) ?? 0, freeOverCents: parseMoney(text.freeOver) ?? 0 },
        tax: { ...s.tax, ratePercent: Math.max(0, Number(text.taxRate) || 0) },
        compliance: { ...s.compliance, minAge: Math.round(Number(text.minAge)) || 18 },
        // Blank copy goes back to the default.
        copy: Object.fromEntries(Object.entries(s.copy).map(([k, v]) => [k, v.trim() ? v : DEFAULT_COPY[k as CopyKey]])) as StoreSettings["copy"],
      }
      // Only store copy that differs from the defaults, so later wording fixes in code still reach unchanged text.
      const storedCopy = Object.fromEntries(Object.entries(next.copy).filter(([k, v]) => v !== DEFAULT_COPY[k as CopyKey]))
      await adminSaveSettings({ data: { ...next, copy: storedCopy as StoreSettings["copy"] } })
      setS(next)
      setText(textFields(next))
      setSaved(JSON.stringify([next, textFields(next)]))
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
      <PageHeader title="Settings" />
      <Tabs
        value={tab}
        onValueChange={(v) => navigate({ search: { tab: v === "general" ? undefined : (v as (typeof TABS)[number]) }, replace: true })}
        className="gap-4"
      >
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="copy">Copy</TabsTrigger>
        </TabsList>
        <TabsContent value="copy" className="flex flex-col gap-6">
          {COPY_GROUPS.map((g) => (
            <Card key={g.title} title={g.title}>
              {g.fields.map((f) => (
                <CopyInput
                  key={f.key}
                  field={f}
                  value={s.copy[f.key]}
                  onChange={(v) => setS((prev) => ({ ...prev, copy: { ...prev.copy, [f.key]: v } }))}
                />
              ))}
            </Card>
          ))}
        </TabsContent>
        <TabsContent value="general" className="flex flex-col gap-6">
        <Card title="Your sign-in">
          <Link to="/account" hash="passkeys" className="text-sm font-medium text-primary underline">
            Manage passkeys and password
          </Link>
        </Card>

        {chatgpt ? <ChatGptCard {...chatgpt} /> : null}

        <Card title="Store">
          <TextField label="Store name" name="storeName" value={s.storeName} onValueChange={(v) => set("storeName", v)} />
          <TextField label="Tagline" name="tagline" value={s.tagline} onValueChange={(v) => set("tagline", v)} />
          <TextField label="New-order and account-request emails go to" name="notifyEmail" type="email" value={s.notifyEmail} onValueChange={(v) => set("notifyEmail", v)} />
          <TextField label="Customer support email" name="supportEmail" type="email" value={s.supportEmail} onValueChange={(v) => set("supportEmail", v)} />
          <TextField label="Time zone" name="timezone" value={s.timezone} onValueChange={(v) => set("timezone", v)} placeholder="America/Chicago" />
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

        <Card title="Payment">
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
              <TextField label="Flat rate ($)" name="flat" inputMode="decimal" value={text.flat} onValueChange={setTextField("flat")} />
              {s.shipping.mode === "free_over" ? (
                <TextField label="Free over ($)" name="freeOver" inputMode="decimal" value={text.freeOver} onValueChange={setTextField("freeOver")} />
              ) : null}
            </div>
          ) : null}
          <SwitchField label="Ask for a shipping address at checkout" checked={s.shipping.collectAddress} onCheckedChange={(v) => setIn("shipping", { collectAddress: v })} />
        </Card>

        <Card title="Sales tax">
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Tax rate (%)"
              name="taxRate"
              inputMode="decimal"
              value={text.taxRate}
              onValueChange={setTextField("taxRate")}
            />
            <TextField label="Label" name="taxLabel" value={s.tax.label} onValueChange={(v) => setIn("tax", { label: v })} />
          </div>
        </Card>

        <Card title="Inventory">
          <SwitchField
            label="Track stock"
            checked={s.inventory.track}
            onCheckedChange={(v) => setIn("inventory", { track: v })}
          />
          {s.inventory.track ? (
            <SwitchField label="Hide sold-out products" checked={s.inventory.hideSoldOut} onCheckedChange={(v) => setIn("inventory", { hideSoldOut: v })} />
          ) : null}
        </Card>

        {flags.liveTracking ? (
        <Card
          title="Package tracking"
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
            value={text.minAge}
            onValueChange={setTextField("minAge")}
          />
          <TextAreaField label="Research-use disclaimer" name="disclaimer" value={s.compliance.disclaimer} onValueChange={(v) => setIn("compliance", { disclaimer: v })} rows={4} />
        </Card>
        </TabsContent>
      </Tabs>

      <BottomBar>
        <div className="site-width">
          <div className="mx-auto flex max-w-2xl justify-end">
            <Btn size="lg" className="w-full sm:w-auto" onClick={save} disabled={saving || !dirty}>
              {saving ? <Spinner data-icon="inline-start" /> : null}
              Save settings
            </Btn>
          </div>
        </div>
      </BottomBar>
    </div>
  )
}

function ChatGptCard({ url, connected }: { url: string; connected: boolean }) {
  const router = useRouter()
  return (
    <Card title="ChatGPT" description="Set up customer accounts by asking ChatGPT. Add this address as a custom MCP server in ChatGPT's Plugins page.">
      <TextField
        label="Server address"
        name="mcpUrl"
        value={url}
        readOnly
        end={
          <Btn
            variant="ghost"
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(url)
              toast.success("Copied")
            }}
          >
            Copy
          </Btn>
        }
      />
      {connected ? (
        <Btn
          variant="secondary"
          onClick={async () => {
            try {
              await disconnectChatGpt()
              toast.success("ChatGPT disconnected")
              router.invalidate()
            } catch (err) {
              toast.error(errorMessage(err))
            }
          }}
        >
          Disconnect ChatGPT
        </Btn>
      ) : null}
    </Card>
  )
}

/** One editable string. Clearing it shows the default as a placeholder, and saving a blank brings the default back. */
function CopyInput({ field, value, onChange }: { field: CopyField; value: string; onChange: (v: string) => void }) {
  const fallback = DEFAULT_COPY[field.key as CopyKey]
  const description = field.tokens?.length ? `Can use ${field.tokens.map((t) => `{${t}}`).join(", ")}` : undefined
  const props = { label: field.label, name: field.key, value, placeholder: fallback, description, onValueChange: onChange }
  return field.multiline ? <TextAreaField {...props} rows={2} /> : <TextField {...props} />
}
