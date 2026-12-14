import { createFileRoute, redirect, useRouter } from "@tanstack/react-router"
import { useState } from "react"
import { AuthCard } from "~/components/auth-card"
import { Alert, Btn, TextField, errorMessage, formValues } from "~/components/ui"
import { getSetupState, setupAdmin } from "~/server/fns/session"

// One-time page to create the owner account. It locks itself once an admin exists.
export const Route = createFileRoute("/setup")({
  beforeLoad: async () => {
    const { needsSetup } = await getSetupState()
    if (!needsSetup) throw redirect({ to: "/login" })
  },
  component: SetupPage,
})

function SetupPage() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  return (
    <AuthCard title="Set up the owner account" description="This is the admin login for managing products, customers and orders.">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          const v = formValues(e.currentTarget)
          try {
            const res = await setupAdmin({ data: { name: v.name, email: v.email, password: v.password } })
            if ("error" in res) return setError(res.error ?? "Setup failed.")
            await router.invalidate()
            await router.navigate({ to: "/admin" })
          } catch (err) {
            setError(errorMessage(err))
          }
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        <TextField label="Your name" name="name" autoComplete="name" required />
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField label="Password" name="password" type="password" autoComplete="new-password" minLength={8} required description="At least 8 characters." />
        <Btn type="submit" size="lg">
          Create owner account
        </Btn>
      </form>
    </AuthCard>
  )
}
