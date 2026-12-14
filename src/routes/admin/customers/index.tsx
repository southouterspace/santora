import { createFileRoute, Link, useRouter } from "@tanstack/react-router"
import { Input } from "~/components/ui/input"
import { useMemo, useState } from "react"
import {
  Alert,
  Btn,
  CheckField,
  PageHeader,
  SelectField,
  Sheet,
  StatusBadge,
  TextField,
  errorMessage,
  formValues,
  toast,
} from "~/components/ui"
import { formatMoney, formatPercent } from "~/lib/money"
import { adminListCustomers, approveCustomer, deleteTier, saveCustomer, saveTier } from "~/server/fns/admin"

export const Route = createFileRoute("/admin/customers/")({
  loader: () => adminListCustomers(),
  component: CustomersPage,
})

type Tier = Awaited<ReturnType<typeof adminListCustomers>>["tiers"][number]

function CustomersPage() {
  const { customers, tiers } = Route.useLoaderData()
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [inviteOpen, setInviteOpen] = useState(false)
  const [tiersOpen, setTiersOpen] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return customers.filter((c) => !q || `${c.name} ${c.email} ${c.phone ?? ""}`.toLowerCase().includes(q))
  }, [customers, query])
  const pending = customers.filter((c) => c.status === "pending")

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Pick a customer to set their pricing."
        actions={
          <>
            <Btn variant="secondary" size="sm" onClick={() => setTiersOpen(true)}>
              Pricing tiers
            </Btn>
            <Btn size="sm" onClick={() => setInviteOpen(true)}>
              Invite customer
            </Btn>
          </>
        }
      />

      {pending.length ? (
        <section className="card mb-4 p-4">
          <h2 className="font-semibold">Waiting for approval</h2>
          <ul className="mt-2 divide-y divide-border/60">
            {pending.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{c.name}</div>
                  <div className="truncate text-sm text-muted-foreground">{c.email}</div>
                </div>
                <Btn
                  size="sm"
                  onClick={async () => {
                    await approveCustomer({ data: { id: c.id } })
                    toast.success(`${c.name} approved`)
                    router.invalidate()
                  }}
                >
                  Approve
                </Btn>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-col gap-3">
        <Input
          type="search"
          aria-label="Search customers"
          placeholder="Search by name, email or phone"
          value={query}
          onValueChange={setQuery}
          className="h-11 text-base sm:h-10"
        />

        {filtered.length === 0 ? (
          <div className="card p-8 text-center text-muted-foreground">
            {customers.length ? "No matches." : "No customers yet. Invite your first one."}
          </div>
        ) : (
          <ul className="card divide-y divide-border/60">
            {filtered.map((c) => {
              const pricing =
                c.percentOff != null
                  ? `${formatPercent(c.percentOff)} off`
                  : c.tierName
                    ? `${c.tierName} (${formatPercent(c.tierPercentOff ?? 0)} off)`
                    : "List price"
              return (
                <li key={c.id}>
                  <Link
                    to="/admin/customers/$id"
                    params={{ id: String(c.id) }}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{c.name || c.email}</div>
                      <div className="truncate text-sm text-muted-foreground">{c.email}</div>
                      <div className="text-xs text-muted-foreground">
                        {pricing}
                        {c.overrides ? ` · ${c.overrides} custom price${c.overrides === 1 ? "" : "s"}` : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge status={c.status} />
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {c.orders} order{c.orders === 1 ? "" : "s"} · {formatMoney(c.spentCents)}
                      </span>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <InviteSheet open={inviteOpen} tiers={tiers} onClose={() => setInviteOpen(false)} onDone={() => router.invalidate()} />
      <TiersSheet open={tiersOpen} tiers={tiers} onClose={() => setTiersOpen(false)} onChange={() => router.invalidate()} />
    </div>
  )
}

function InviteSheet({ open, tiers, onClose, onDone }: { open: boolean; tiers: Tier[]; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [tierId, setTierId] = useState("none")
  const [send, setSend] = useState(true)
  const [result, setResult] = useState<{
    link: string
    emailed: boolean
    name: string
  } | null>(null)

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          onClose()
          setResult(null)
          setError(null)
        }
      }}
      title={result ? "Invite ready" : "Invite customer"}
      description={result ? undefined : "They'll set their own password from the invite link."}
    >
      {result ? (
        <div className="flex flex-col gap-3 pb-4">
          <Alert tone="success">
            {result.emailed
              ? `We emailed ${result.name} an invite.`
              : `Send ${result.name} this link (text or email). It works for 14 days.`}
          </Alert>
          <Input readOnly value={result.link} className="h-11 text-sm sm:h-10" onFocus={(e) => e.currentTarget.select()} />
          <Btn
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard?.writeText(result.link)
              toast.success("Link copied")
            }}
          >
            Copy link
          </Btn>
          <Btn
            onClick={() => {
              setResult(null)
              onClose()
            }}
          >
            Done
          </Btn>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4 pb-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setError(null)
            const v = formValues(e.currentTarget)
            try {
              const res = await saveCustomer({
                data: {
                  name: v.name,
                  email: v.email,
                  phone: v.phone || null,
                  tierId: tierId === "none" ? null : Number(tierId),
                  percentOff: v.percentOff ? Number(v.percentOff) : null,
                  notes: null,
                  sendInvite: send,
                },
              })
              if ("error" in res) return setError(res.error ?? "Couldn't create the customer.")
              setResult({
                link: res.inviteLink ?? "",
                emailed: res.emailed,
                name: v.name,
              })
              onDone()
            } catch (err) {
              setError(errorMessage(err))
            }
          }}
        >
          {error ? <Alert>{error}</Alert> : null}
          <TextField label="Name" name="name" required />
          <TextField label="Email" name="email" type="email" required />
          <TextField label="Phone (optional)" name="phone" type="tel" />
          <SelectField
            label="Pricing tier"
            value={tierId}
            onValueChange={setTierId}
            options={[
              { value: "none", label: "No tier (list price)" },
              ...tiers.map((t) => ({
                value: String(t.id),
                label: `${t.name} · ${formatPercent(t.percentOff)} off`,
              })),
            ]}
          />
          <TextField
            label="Or their own % off (optional)"
            name="percentOff"
            inputMode="decimal"
            description="Overrides the tier. You can set exact prices per product after."
          />
          <CheckField checked={send} onCheckedChange={(c) => setSend(c === true)}>
            Email them the invite now
          </CheckField>
          <Btn type="submit" size="lg">
            Create invite
          </Btn>
        </form>
      )}
    </Sheet>
  )
}

function TiersSheet({ open, tiers, onClose, onChange }: { open: boolean; tiers: Tier[]; onClose: () => void; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null)
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Pricing tiers"
      description="Group customers by discount, like Wholesale 20% off. Changing a tier updates everyone in it."
    >
      <div className="flex flex-col gap-3 pb-4">
        {tiers.map((t) => (
          <form
            key={t.id}
            className="flex items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault()
              const v = formValues(e.currentTarget)
              await saveTier({
                data: {
                  id: t.id,
                  name: v.name,
                  percentOff: Number(v.percentOff),
                },
              })
              toast.success("Tier saved")
              onChange()
            }}
          >
            <TextField label="Name" name="name" defaultValue={t.name} className="flex-1" />
            <TextField label="% off" name="percentOff" defaultValue={String(t.percentOff)} inputMode="decimal" className="w-20" />
            <Btn type="submit" variant="secondary">
              Save
            </Btn>
            <Btn
              variant="ghost"
              aria-label={`Delete ${t.name}`}
              onClick={async () => {
                if (!window.confirm(`Delete tier ${t.name}? Its customers go back to list price.`)) return
                await deleteTier({ data: { id: t.id } })
                onChange()
              }}
            >
              ✕
            </Btn>
          </form>
        ))}
        <form
          className="mt-2 flex items-end gap-2 border-t border-border pt-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setError(null)
            const form = e.currentTarget
            const v = formValues(form)
            try {
              await saveTier({
                data: { name: v.name, percentOff: Number(v.percentOff || 0) },
              })
              form.reset()
              onChange()
            } catch (err) {
              setError(errorMessage(err))
            }
          }}
        >
          <TextField label="New tier" name="name" placeholder="Wholesale" className="flex-1" required />
          <TextField label="% off" name="percentOff" inputMode="decimal" className="w-20" required />
          <Btn type="submit">Add</Btn>
        </form>
        {error ? <Alert>{error}</Alert> : null}
      </div>
    </Sheet>
  )
}
