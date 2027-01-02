import handler from "@tanstack/react-start/server-entry"
import { and, eq, isNotNull } from "drizzle-orm"
import { canonicalRedirect } from "./lib/canonical"
import { db, schema } from "./server/db"
import { sendStatusEmail } from "./server/emails"
import { flags } from "./server/flags"
import { connectRoute } from "./server/mcp/paths"
import { loadSettings } from "./server/settings-store"
import { refreshOrderTracking } from "./server/tracking"
import { vars } from "./server/vars"

// Imported here, at startup, on purpose: Cloudflare starts the Worker while the visitor's TLS handshake
// is still in progress, so code evaluated at startup costs the visitor nothing. Left to load on first use,
// the router, server functions and Better Auth cost a new isolate 100-200 ms of CPU inside a request.
import { getRouter } from "./router"
import "./server/fns/shop"
import "./server/fns/session"
import "./server/fns/admin"
import "./server/fns/drafts"
import "./server/fns/connect"
import "./server/better-auth"

// Page components are still split into small chunks; load them in the background after an isolate's
// first request so later requests never wait for them.
let warmed = false
async function warmUp() {
  const router = getRouter()
  await Promise.all(Object.values(router.routesById).map((route) => router.loadRouteChunk(route as never)))
}

export default {
  fetch: (request, _env, ctx) => {
    const canonical = canonicalRedirect(request.url, vars.APP_URL)
    if (canonical) {
      return new Response(null, { status: 308, headers: { location: canonical, "cache-control": "public, max-age=3600" } })
    }
    // Browsers ask for these icons on their own. Real files in public/ are served before the Worker runs,
    // so reaching here means there is none: answer at once instead of rendering the app's 404 page.
    const { pathname } = new URL(request.url)
    if (pathname === "/favicon.ico" || pathname.startsWith("/apple-touch-icon")) {
      return new Response(null, { status: 404, headers: { "cache-control": "public, max-age=86400" } })
    }
    const connect = flags.chatgpt ? connectRoute(request) : null
    if (connect) return connect
    const response = handler.fetch(request)
    if (!warmed) {
      warmed = true
      ctx.waitUntil(
        Promise.resolve(response)
          .then(() => warmUp())
          .catch((err: unknown) => console.warn("[warm-up]", err)),
      )
    }
    return response
  },

  // Cron (see wrangler.jsonc): refresh live tracking for shipped orders when a provider is configured.
  async scheduled(_event, _env, ctx) {
    ctx.waitUntil(
      (async () => {
        const settings = await loadSettings()
        if (settings.tracking.provider === "none") return
        const shipped = await db()
          .select({ id: schema.orders.id })
          .from(schema.orders)
          .where(and(eq(schema.orders.status, "shipped"), isNotNull(schema.orders.trackingNumber)))
        for (const { id } of shipped) {
          try {
            const result = await refreshOrderTracking(settings, id)
            if (result?.becameDelivered) {
              const [o] = await db().select().from(schema.orders).where(eq(schema.orders.id, id))
              await sendStatusEmail(settings, o, "delivered")
            }
          } catch (err) {
            console.error(`[tracking] order ${id}`, err)
          }
        }
      })(),
    )
  },
} satisfies ExportedHandler<Env>
