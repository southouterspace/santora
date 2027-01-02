import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { AuthCard } from "~/components/auth-card"
import { Alert, Btn, errorMessage } from "~/components/ui"
import { authClient } from "~/lib/auth-client"
import { searchParams, str } from "~/lib/search"
import { getConnectRequest } from "~/server/fns/connect"

// The "allow ChatGPT?" page. /connect/consent (src/server/mcp/paths.ts) sends admins here.
const validateSearch = searchParams({ request: str })

export const Route = createFileRoute("/connect")({
  validateSearch,
  loaderDeps: ({ search }) => ({ request: search.request ?? "" }),
  loader: ({ deps }) => getConnectRequest({ data: deps }),
  component: ConnectPage,
})

function ConnectPage() {
  const info = Route.useLoaderData()
  const { request } = Route.useSearch()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!info.valid) {
    return (
      <AuthCard title="Connect ChatGPT">
        <p className="text-sm text-muted-foreground">This request has expired. Start again from ChatGPT.</p>
      </AuthCard>
    )
  }

  async function answer(accept: boolean) {
    setError(null)
    setBusy(true)
    try {
      const res = await authClient.$fetch<{ url: string }>("/oauth2/consent", { method: "POST", body: { accept, oauth_query: request } })
      // The auth client itself follows the redirect back to ChatGPT.
      if (res.data?.url) return
      setError("This request has expired. Start again from ChatGPT.")
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  return (
    <AuthCard title="Connect ChatGPT" description={`Signed in as ${info.email}`}>
      <div className="flex flex-col gap-4">
        {error ? <Alert>{error}</Alert> : null}
        {info.isAdmin ? (
          <>
            <div className="text-sm">
              <p>ChatGPT will be able to:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>See customers, their orders and their prices</li>
                <li>Create accounts and email invites</li>
                <li>Change customer details, discounts and special prices</li>
                <li>Approve accounts or turn them off</li>
              </ul>
            </div>
            <Btn variant="accent" size="lg" disabled={busy} onClick={() => answer(true)}>
              Allow
            </Btn>
          </>
        ) : (
          <p className="text-sm">Only store admins can connect ChatGPT.</p>
        )}
        <Btn variant="secondary" size="lg" disabled={busy} onClick={() => answer(false)}>
          Cancel
        </Btn>
        <p className="text-xs text-muted-foreground">You'll go back to {info.returnsTo}.</p>
      </div>
    </AuthCard>
  )
}
