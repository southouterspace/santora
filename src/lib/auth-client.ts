import { passkeyClient } from "@better-auth/passkey/client"
import { adminClient, inferAdditionalFields, magicLinkClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"

export const authClient = createAuthClient({
  plugins: [
    adminClient(),
    magicLinkClient(),
    passkeyClient(),
    inferAdditionalFields({ user: { phone: { type: "string", required: false }, status: { type: "string", required: false } } }),
  ],
})
