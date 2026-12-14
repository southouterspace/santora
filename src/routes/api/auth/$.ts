import { createFileRoute } from "@tanstack/react-router"

// Better Auth is large, so it is loaded only when one of its endpoints is called.
const handle = async (request: Request) => (await import("~/server/better-auth")).getAuth().handler(request)

// Better Auth's endpoints (sign-in, passkeys, magic links, password reset...).
export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
})
