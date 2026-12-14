import handler from "@tanstack/react-start/server-entry"
import { and, eq, isNotNull } from "drizzle-orm"
import { db, schema } from "./server/db"
import { sendStatusEmail } from "./server/emails"
import { loadSettings } from "./server/settings-store"
import { refreshOrderTracking } from "./server/tracking"

export default {
  fetch: (request) => {
    // Browsers ask for these icons on their own. Real files in public/ are served before the Worker runs,
    // so reaching here means there is none: answer at once instead of rendering the app's 404 page.
    const { pathname } = new URL(request.url)
    if (pathname === "/favicon.ico" || pathname.startsWith("/apple-touch-icon")) {
      return new Response(null, { status: 404, headers: { "cache-control": "public, max-age=86400" } })
    }
    return handler.fetch(request)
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
