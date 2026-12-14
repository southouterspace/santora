import { createFileRoute } from "@tanstack/react-router"
import { getAuth } from "~/server/better-auth"

// Better Auth's endpoints (sign-in, passkeys, magic links, password reset...).
export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => getAuth().handler(request),
      POST: ({ request }) => getAuth().handler(request),
    },
  },
})
