import handler from "@tanstack/react-start/server-entry"
import { and, eq, isNotNull } from "drizzle-orm"
import { db, schema } from "./server/db"
import { sendStatusEmail } from "./server/emails"
import { loadSettings } from "./server/settings-store"
import { refreshOrderTracking } from "./server/tracking"

// Page code and server functions are split into chunks that load on first use, which costs a fresh
// isolate 50-150 ms of CPU per page type. After an isolate answers its first request, load everything
// in the background so later requests to that isolate never pay it.
let warmed = false
async function warmUp() {
  const [{ getRouter }] = await Promise.all([
    import("./router"),
    import("./server/fns/shop"),
    import("./server/fns/session"),
    import("./server/fns/admin"),
    import("./server/fns/drafts"),
    import("./server/better-auth").then((m) => m.getAuth()),
  ])
  const router = getRouter()
  await Promise.all(Object.values(router.routesById).map((route) => router.loadRouteChunk(route as never)))
}

export default {
  fetch: (request, _env, ctx) => {
    // Browsers ask for these icons on their own. Real files in public/ are served before the Worker runs,
    // so reaching here means there is none: answer at once instead of rendering the app's 404 page.
    const { pathname } = new URL(request.url)
    if (pathname === "/favicon.ico" || pathname.startsWith("/apple-touch-icon")) {
      return new Response(null, { status: 404, headers: { "cache-control": "public, max-age=86400" } })
    }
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
