import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { AuthCard } from "~/components/auth-card"
import { Alert, Btn, TextField, formValues } from "~/components/ui"
import { authClient } from "~/lib/auth-client"
import { getSetupState } from "~/server/fns/session"

export const Route = createFileRoute("/login")({
  beforeLoad: async ({ context }) => {
    if (context.viewer.user) throw redirect({ to: context.viewer.user.role === "admin" ? "/admin" : "/" })
    const { needsSetup } = await getSetupState()
    if (needsSetup) throw redirect({ to: "/setup" })
  },
  component: LoginPage,
})

type Mode = "password" | "magic" | "forgot" | "sent-magic" | "sent-reset"

function LoginPage() {
  const { viewer } = Route.useRouteContext()
  const { flags } = viewer
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>("password")
  const [email, setEmail] = useState("")

  async function finish() {
    await router.invalidate()
    const v = router.state.matches[0]?.context as { viewer?: { user?: { role?: string } } } | undefined
    await router.navigate({ to: v?.viewer?.user?.role === "admin" ? "/admin" : "/" })
  }

  // Offer passkeys through the browser's autofill when the device has one saved.
  useEffect(() => {
    if (!flags.passkeys || typeof PublicKeyCredential === "undefined") return
    PublicKeyCredential.isConditionalMediationAvailable?.().then((ok) => {
      if (!ok) return
      authClient.signIn.passkey({ autoFill: true }).then((res) => {
        if (res && !res.error) finish()
      })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flags.passkeys])

  if (mode === "sent-magic" || mode === "sent-reset") {
    return (
      <AuthCard title="Check your email">
        <p className="text-sm text-gray-700">
          {mode === "sent-magic"
            ? `If ${email} has an account, we sent a sign-in link. It works for 15 minutes.`
            : `If ${email} has an account, we sent a link to reset the password.`}
        </p>
        <Btn variant="link" className="mt-4" onClick={() => setMode("password")}>
          Back to sign in
        </Btn>
      </AuthCard>
    )
  }

  if (mode === "magic" || mode === "forgot") {
    const magic = mode === "magic"
    return (
      <AuthCard
        title={magic ? "Email me a sign-in link" : "Reset password"}
        description={magic ? "No password needed. We'll email you a link that signs you in." : "We'll email you a link to choose a new password."}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setError(null)
            const address = formValues(e.currentTarget).email
            setEmail(address)
            const res = magic
              ? await authClient.signIn.magicLink({ email: address, callbackURL: "/" })
              : await authClient.requestPasswordReset({ email: address, redirectTo: "/reset-password" })
            if (res.error && res.error.status !== 404) return setError(res.error.message ?? "Something went wrong.")
            setMode(magic ? "sent-magic" : "sent-reset")
          }}
        >
          {error ? <Alert>{error}</Alert> : null}
          <TextField label="Email" name="email" type="email" autoComplete="email" defaultValue={email} required />
          <Btn type="submit" size="lg">
            {magic ? "Send sign-in link" : "Send reset link"}
          </Btn>
          <Btn variant="link" onClick={() => setMode("password")}>
            Back to sign in
          </Btn>
        </form>
      </AuthCard>
    )
  }

  return (
    <AuthCard title="Sign in" description={viewer.store.storeName}>
      <div className="flex flex-col gap-4">
        {flags.passkeys ? (
          <>
            <Btn
              variant="secondary"
              size="lg"
              onClick={async () => {
                setError(null)
                const res = await authClient.signIn.passkey()
                if (res?.error) return setError(res.error.message ?? "Couldn't sign in with a passkey.")
                await finish()
              }}
            >
              Sign in with a passkey
            </Btn>
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <span className="h-px flex-1 bg-gray-200" /> or use your password <span className="h-px flex-1 bg-gray-200" />
            </div>
          </>
        ) : null}
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setError(null)
            const v = formValues(e.currentTarget)
            setEmail(v.email)
            const res = await authClient.signIn.email({ email: v.email, password: v.password })
            if (res.error) {
              return setError(res.error.status === 401 ? "Email or password is incorrect." : (res.error.message ?? "Couldn't sign in."))
            }
            await finish()
          }}
        >
          {error ? <Alert>{error}</Alert> : null}
          <TextField label="Email" name="email" type="email" autoComplete="username webauthn" required />
          <TextField label="Password" name="password" type="password" autoComplete="current-password webauthn" required />
          <Btn type="submit" size="lg">
            Sign in
          </Btn>
        </form>
        <div className="flex flex-col gap-1 text-sm">
          {flags.magicLink ? (
            <Btn variant="link" size="sm" className="self-start" onClick={() => setMode("magic")}>
              Email me a sign-in link instead
            </Btn>
          ) : null}
          <Btn variant="link" size="sm" className="self-start" onClick={() => setMode("forgot")}>
            Forgot password?
          </Btn>
          {viewer.store.signupMode !== "invite" ? (
            <Link to="/signup" className="text-brand-700 underline-offset-2 hover:underline">
              Create account
            </Link>
          ) : null}
        </div>
      </div>
    </AuthCard>
  )
}
