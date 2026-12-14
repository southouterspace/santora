import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { useState } from "react"
import { AuthCard } from "~/components/auth-card"
import { Alert, Btn, CheckField, TextField, formValues } from "~/components/ui"
import { authClient } from "~/lib/auth-client"

export const Route = createFileRoute("/signup")({
  beforeLoad: ({ context }) => {
    if (context.viewer.user) throw redirect({ to: "/" })
    if (context.viewer.store.signupMode === "invite") throw redirect({ to: "/login" })
  },
  component: SignupPage,
})

function SignupPage() {
  const { viewer } = Route.useRouteContext()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [accept, setAccept] = useState(false)
  const [pending, setPending] = useState(false)

  if (pending) {
    return (
      <AuthCard title="Thanks for signing up">
        <p className="text-sm text-muted-foreground">We'll email you once your account is approved.</p>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Create account"
      description={viewer.store.signupMode === "approval" ? "New accounts are approved before they can order." : undefined}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          if (!accept) return setError("Please accept the terms to continue.")
          const v = formValues(e.currentTarget)
          const res = await authClient.signUp.email({ name: v.name, email: v.email, password: v.password, phone: v.phone || undefined })
          if (res.error) {
            // Approval mode: the account exists but can't sign in yet.
            if (res.error.status === 403 && viewer.store.signupMode === "approval") return setPending(true)
            return setError(res.error.message ?? "Couldn't create the account.")
          }
          await router.invalidate()
          await router.navigate({ to: "/" })
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        <TextField label="Name" name="name" autoComplete="name" required />
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField label="Phone (optional)" name="phone" type="tel" autoComplete="tel" />
        <TextField label="Password" name="password" type="password" autoComplete="new-password" minLength={8} required description="At least 8 characters." />
        <CheckField checked={accept} onCheckedChange={(c) => setAccept(c === true)}>
          I'm {viewer.store.compliance.minAge} or older and agree to the{" "}
          <Link to="/terms" target="_blank" className="text-primary underline">
            terms and research-use policy
          </Link>
          .
        </CheckField>
        <Btn type="submit" size="lg">
          Create account
        </Btn>
      </form>
    </AuthCard>
  )
}
