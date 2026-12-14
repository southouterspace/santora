import { createFileRoute, Link, useRouter } from "@tanstack/react-router"
import { useState } from "react"
import { z } from "zod"
import { AuthCard } from "~/components/auth-card"
import { Alert, Btn, TextField, formValues } from "~/components/ui"
import { authClient } from "~/lib/auth-client"

// Better Auth sends people here from the reset email with ?token=...
export const Route = createFileRoute("/reset-password")({
  validateSearch: z.object({ token: z.string().optional(), error: z.string().optional() }),
  component: ResetPasswordPage,
})

function ResetPasswordPage() {
  const { token, error: linkError } = Route.useSearch()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  if (!token || linkError) {
    return (
      <AuthCard title="This link has expired">
        <p className="text-sm text-muted-foreground">Reset links work once, for 1 hour. Ask for a new one from the sign-in page.</p>
        <Link to="/login" className="mt-4 inline-block text-primary underline">
          Go to sign in
        </Link>
      </AuthCard>
    )
  }
  if (done) {
    return (
      <AuthCard title="Password changed">
        <p className="text-sm text-muted-foreground">Sign in with your new password.</p>
        <Btn className="mt-4" onClick={() => router.navigate({ to: "/login" })}>
          Sign in
        </Btn>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Choose a new password">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          const v = formValues(e.currentTarget)
          if (v.password !== v.confirm) return setError("Passwords don't match.")
          const res = await authClient.resetPassword({ newPassword: v.password, token })
          if (res.error) return setError(res.error.message ?? "Couldn't reset the password.")
          setDone(true)
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        <TextField label="New password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        <TextField label="Confirm password" name="confirm" type="password" autoComplete="new-password" required />
        <Btn type="submit" size="lg">
          Save password
        </Btn>
      </form>
    </AuthCard>
  )
}
