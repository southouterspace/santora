import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { useState } from "react"
import { AuthCard } from "~/components/auth-card"
import { Alert, Btn, CheckField, TextField, errorMessage, formValues } from "~/components/ui"
import { authClient } from "~/lib/auth-client"
import { getInviteInfo, redeemInvite } from "~/server/fns/session"

// Invite links: the customer sets a first password, then can add a passkey.
export const Route = createFileRoute("/account-link/$token")({
  loader: async ({ params }) => {
    const info = await getInviteInfo({ data: { token: params.token } })
    // Already set up with this link: go to the shop, where the passkey prompt shows if they have none.
    if (!info.valid && info.mine) throw redirect({ to: "/" })
    return info
  },
  component: AccountLinkPage,
})

function AccountLinkPage() {
  const info = Route.useLoaderData()
  const { token } = Route.useParams()
  const { viewer } = Route.useRouteContext()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [accept, setAccept] = useState(false)
  const [step, setStep] = useState<"password" | "passkey">("password")
  const [userId, setUserId] = useState<string | null>(null)

  async function done() {
    await router.invalidate()
    await router.navigate({ to: "/" })
  }

  if (!info.valid) {
    return (
      <AuthCard title="This link has expired">
        <p className="text-sm text-muted-foreground">Invite links work once and expire after 14 days. Ask for a new one, or reset your password from the sign-in page.</p>
        <Link to="/login" className="mt-4 inline-block text-primary underline">
          Go to sign in
        </Link>
      </AuthCard>
    )
  }

  if (step === "passkey") {
    return (
      <AuthCard title="Sign in faster next time" description="Save a passkey so you can sign in with Face ID, Touch ID or your phone's screen lock instead of typing a password.">
        {error ? <div className="mb-4"><Alert>{error}</Alert></div> : null}
        <div className="flex flex-col gap-3">
          <Btn
            size="lg"
            onClick={async () => {
              setError(null)
              const res = await authClient.passkey.addPasskey({ name: "This device" })
              if (res?.error) return setError(res.error.message ?? "Couldn't save the passkey. You can add one later from Account.")
              await done()
            }}
          >
            Save a passkey
          </Btn>
          <Btn
            variant="secondary"
            size="lg"
            onClick={async () => {
              if (userId) localStorage.setItem(`santora-passkey-prompt-${userId}`, "1")
              await done()
            }}
          >
            Not now
          </Btn>
        </div>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={`Welcome${info.name ? `, ${info.name.split(" ")[0]}` : ""}`}
      description={`Set a password for ${info.email} to start ordering.`}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          const v = formValues(e.currentTarget)
          if (v.password !== v.confirm) return setError("Passwords don't match.")
          if (!accept) return setError("Please accept the terms to continue.")
          try {
            const res = await redeemInvite({ data: { token, password: v.password, acceptTerms: true } })
            if ("error" in res) return setError(res.error ?? "Couldn't save the password.")
            setUserId(res.userId)
            const canPasskey = viewer.flags.passkeys && typeof PublicKeyCredential !== "undefined"
            if (canPasskey) setStep("passkey")
            else await done()
          } catch (err) {
            setError(errorMessage(err))
          }
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        <input type="email" name="username" autoComplete="username" value={info.email} readOnly hidden />
        <TextField label="Password" name="password" type="password" autoComplete="new-password" minLength={8} required description="At least 8 characters." />
        <TextField label="Confirm password" name="confirm" type="password" autoComplete="new-password" required />
        <CheckField checked={accept} onCheckedChange={(c) => setAccept(c === true)}>
          I'm {viewer.store.compliance.minAge} or older and agree to the{" "}
          <Link to="/terms" target="_blank" className="text-primary underline">
            terms and research-use policy
          </Link>
          .
        </CheckField>
        <Btn type="submit" size="lg">
          Set password and continue
        </Btn>
      </form>
    </AuthCard>
  )
}
