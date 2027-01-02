import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { nextPath } from "~/lib/next-path"
import { searchParams, str } from "~/lib/search"
import { useEffect, useState } from "react"
import { AuthCard } from "~/components/auth-card"
import { Alert, Btn, TextField, formValues } from "~/components/ui"
import { authClient } from "~/lib/auth-client"
import { getSetupState } from "~/server/fns/session"

const validateSearch = searchParams({ error: str, next: nextPath })

export const Route = createFileRoute("/login")({
  validateSearch,
  beforeLoad: async ({ context, search }) => {
    // With `next`, Better Auth has just said this browser needs to sign in, so show the form.
    if (context.viewer.user && !search.next) throw redirect({ to: context.viewer.user.role === "admin" ? "/admin" : "/" })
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
  const { error: linkError, next } = Route.useSearch()
  const [error, setError] = useState<string | null>(linkError ? socialErrorMessage(linkError) : null)
  const [mode, setMode] = useState<Mode>("password")
  const [email, setEmail] = useState("")

  async function finish() {
    if (next) return window.location.assign(next)
    await router.invalidate()
    const v = router.state.matches[0]?.context as { viewer?: typeof viewer } | undefined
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
        <p className="text-sm text-muted-foreground">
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
              ? await authClient.signIn.magicLink({ email: address, callbackURL: next ?? "/" })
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
    <AuthCard title="Sign in" description={next ? "Use your admin account to connect ChatGPT." : undefined}>
      <div className="flex flex-col gap-4">
        {viewer.googleSignIn ? (
          <Btn
            variant="secondary"
            size="lg"
            onClick={async () => {
              setError(null)
              const res = await authClient.signIn.social({ provider: "google", callbackURL: next ?? "/", errorCallbackURL: "/login" })
              if (res?.error) setError(res.error.message ?? "Couldn't start Google sign-in.")
            }}
          >
            <GoogleIcon /> Continue with Google
          </Btn>
        ) : null}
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
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-muted" /> or use your password <span className="h-px flex-1 bg-muted" />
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
            <Link to="/signup" className="text-primary underline-offset-2 hover:underline">
              Create account
            </Link>
          ) : null}
        </div>
      </div>
    </AuthCard>
  )
}

function socialErrorMessage(code: string) {
  const c = code.toLowerCase()
  if (c.includes("signup") || c.includes("sign_up") || c.includes("create_user") || c.includes("invitation") || c.includes("forbidden")) {
    return "There's no account for that Google email. Ask us for an invite, or sign in with the email we invited."
  }
  if (c.includes("approval")) return "Your account is waiting for approval."
  if (c.includes("not active")) return "This account is not active. Contact us for help."
  return "Google sign-in didn't work. Try again, or use your email and password."
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
