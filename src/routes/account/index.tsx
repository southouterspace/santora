import type { Passkey } from "@better-auth/passkey"
import { createFileRoute, Link, useRouter } from "@tanstack/react-router"
import { useFormatDate } from "~/lib/dates"
import { useEffect, useState } from "react"
import { Alert, Btn, PageHeader, StatusBadge, TextField, buttonClass, errorMessage, formValues, toast } from "~/components/ui"
import { authClient } from "~/lib/auth-client"
import { formatMoney } from "~/lib/money"
import { useCopy } from "~/lib/use-copy"
import { getAccount, getMyOrders, updateAccount } from "~/server/fns/shop"

export const Route = createFileRoute("/account/")({
  loader: async () => {
    const [account, orders] = await Promise.all([getAccount(), getMyOrders()])
    return { account, orders }
  },
  component: AccountPage,
})

function AccountPage() {
  const { account: a, orders } = Route.useLoaderData()
  const router = useRouter()
  const { viewer } = Route.useRouteContext()
  const [error, setError] = useState<string | null>(null)
  const [pwError, setPwError] = useState<string | null>(null)

  async function signOut() {
    await authClient.signOut()
    await router.invalidate()
    router.navigate({ to: "/login" })
  }

  return (
    <div className="page mx-auto max-w-xl px-4 pt-6 pb-16 lg:max-w-6xl">
      <PageHeader
        title="My Account"
        description={a.email}
        actions={
          <Btn variant="secondary" size="sm" onClick={signOut}>
            Sign out
          </Btn>
        }
      />
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start">
        <Orders orders={orders} />
        <div className="flex flex-col gap-6">
          {viewer.flags.passkeys ? <Passkeys /> : null}
          <form
            className="card flex flex-col gap-4 p-4"
            onSubmit={async (e) => {
              e.preventDefault()
              setError(null)
              try {
                const v = formValues(e.currentTarget)
                await updateAccount({ data: { name: v.name, phone: v.phone, line1: v.line1, line2: v.line2, city: v.city, state: v.state, postalCode: v.postalCode } })
                toast.success("Saved")
              } catch (err) {
                setError(errorMessage(err))
              }
            }}
          >
            <h2 className="text-lg font-semibold">Details</h2>
            {error ? <Alert>{error}</Alert> : null}
            <TextField label="Name" name="name" defaultValue={a.name} autoComplete="name" required />
            <TextField label="Phone" name="phone" type="tel" defaultValue={a.phone} autoComplete="tel" />
            <TextField label="Street address" name="line1" defaultValue={a.line1} autoComplete="address-line1" />
            <TextField label="Apt, suite" name="line2" defaultValue={a.line2} autoComplete="address-line2" />
            <div className="grid grid-cols-6 gap-3">
              <TextField label="City" name="city" defaultValue={a.city} autoComplete="address-level2" className="col-span-6 sm:col-span-3" />
              <TextField label="State" name="state" defaultValue={a.state} autoComplete="address-level1" className="col-span-3 sm:col-span-1" />
              <TextField label="ZIP" name="postalCode" defaultValue={a.postalCode} autoComplete="postal-code" className="col-span-3 sm:col-span-2" />
            </div>
            <Btn type="submit">Save details</Btn>
          </form>

          <form
            className="card flex flex-col gap-4 p-4"
            onSubmit={async (e) => {
              e.preventDefault()
              setPwError(null)
              const form = e.currentTarget
              const v = formValues(form)
              try {
                const res = await authClient.changePassword({ currentPassword: v.current, newPassword: v.next, revokeOtherSessions: true })
                if (res.error) return setPwError(res.error.status === 400 ? "Current password is incorrect." : (res.error.message ?? "Couldn't change the password."))
                form.reset()
                toast.success("Password changed")
              } catch (err) {
                setPwError(errorMessage(err))
              }
            }}
          >
            <h2 className="text-lg font-semibold">Change password</h2>
            {pwError ? <Alert>{pwError}</Alert> : null}
            <input type="email" name="username" autoComplete="username" value={a.email} readOnly hidden />
            <TextField label="Current password" name="current" type="password" autoComplete="current-password" required />
            <TextField label="New password" name="next" type="password" autoComplete="new-password" minLength={8} required />
            <Btn type="submit" variant="secondary">
              Change password
            </Btn>
          </form>
        </div>
      </div>
    </div>
  )
}

const RECENT_ORDERS = 5

function Orders({ orders }: { orders: Awaited<ReturnType<typeof getMyOrders>> }) {
  const fmt = useFormatDate()
  const copy = useCopy()
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? orders : orders.slice(0, RECENT_ORDERS)
  return (
    <section className="card p-4">
      <h2 className="text-lg font-semibold">Orders</h2>
      {orders.length === 0 ? (
        <div className="mt-4 flex flex-col items-start gap-4">
          <p className="text-sm text-muted-foreground">{copy["orders.empty"]}</p>
          <Link to="/" className={buttonClass("primary", "md")}>
            Browse products
          </Link>
        </div>
      ) : (
        <ul className="-mx-4 mt-2 divide-y divide-border/60">
          {shown.map((o) => (
            <li key={o.orderNumber}>
              <Link
                to="/account/orders/$orderNumber"
                params={{ orderNumber: o.orderNumber }}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted"
              >
                <div>
                  <div className="font-medium">{o.orderNumber}</div>
                  <div className="text-sm text-muted-foreground">{fmt(o.createdAt)}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="font-semibold tabular-nums">{formatMoney(o.totalCents)}</span>
                  <StatusBadge status={o.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {orders.length > shown.length ? (
        <Btn variant="secondary" className="mt-2 w-full" onClick={() => setShowAll(true)}>
          Show all {orders.length} orders
        </Btn>
      ) : null}
    </section>
  )
}

function Passkeys() {
  const fmt = useFormatDate()
  const router = useRouter()
  const [list, setList] = useState<Passkey[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const res = await authClient.passkey.listUserPasskeys()
    setList(res.data ?? [])
  }
  useEffect(() => {
    load()
  }, [])

  return (
    <section id="passkeys" className="card flex scroll-mt-20 flex-col gap-4 p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Passkeys</h2>
        <p className="text-sm text-muted-foreground">Sign in with Face ID, Touch ID or your phone's screen lock instead of a password.</p>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      {list === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">No passkeys yet.</p>
      ) : (
        <ul className="divide-y divide-border/60 rounded-3xl border border-border">
          {list.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div>
                <div className="font-medium">{p.name || "Passkey"}</div>
                <div className="text-xs text-muted-foreground">Added {fmt(new Date(p.createdAt).getTime())}</div>
              </div>
              <Btn
                variant="ghost"
                size="sm"
                onClick={async () => {
                  const res = await authClient.passkey.deletePasskey({ id: p.id })
                  if (res.error) return setError(res.error.message ?? "Couldn't remove the passkey.")
                  toast.success("Passkey removed")
                  load()
                }}
              >
                Remove
              </Btn>
            </li>
          ))}
        </ul>
      )}
      <Btn
        variant="secondary"
        onClick={async () => {
          setError(null)
          const res = await authClient.passkey.addPasskey({ name: deviceName() })
          if (res?.error) return setError(res.error.message ?? "Couldn't add the passkey.")
          toast.success("Passkey added")
          load()
          router.invalidate()
        }}
      >
        Add a passkey
      </Btn>
    </section>
  )
}

function deviceName() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent
  if (/iPhone/.test(ua)) return "iPhone"
  if (/iPad/.test(ua)) return "iPad"
  if (/Android/.test(ua)) return "Android"
  if (/Mac/.test(ua)) return "Mac"
  if (/Windows/.test(ua)) return "Windows PC"
  return "This device"
}
