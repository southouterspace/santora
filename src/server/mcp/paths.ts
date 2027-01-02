// The raw-HTTP side of connecting ChatGPT, called from src/server.ts before the router.

/** OAuth parameters that restart a sign-in request. Leaves out the signature, and `prompt`, which would ask for sign-in again. */
const AUTHORIZE_PARAMS = ["response_type", "client_id", "redirect_uri", "scope", "state", "code_challenge", "code_challenge_method", "resource", "nonce"]

export const AUTHORIZE_PATH = "/api/auth/oauth2/authorize"

/** Answers /mcp, its discovery documents and the two sign-in hops, or returns null for every other path. */
export function connectRoute(request: Request): Promise<Response> | Response | null {
  const url = new URL(request.url)
  if (url.pathname === "/mcp") return import("./http").then((m) => m.handleMcp(request))
  if (url.pathname.startsWith("/.well-known/oauth-")) return import("../better-auth").then((m) => m.getAuth().handler(request))

  // Better Auth sends the browser here with a signed query string. The router would rewrite that query
  // (numbers, repeated keys), which breaks the signature, so pass it to the page as one opaque value.
  if (url.pathname === "/connect/login") {
    const params = new URLSearchParams()
    for (const key of AUTHORIZE_PARAMS) for (const v of url.searchParams.getAll(key)) params.append(key, v)
    return redirect(`/login?next=${encodeURIComponent(`${AUTHORIZE_PATH}?${params}`)}`)
  }
  if (url.pathname === "/connect/consent") return redirect(`/connect?request=${encodeURIComponent(url.search.slice(1))}`)
  return null
}

function redirect(location: string) {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } })
}
