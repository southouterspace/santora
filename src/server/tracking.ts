import { flags } from "./flags"
import { env } from "cloudflare:workers"
import { eq } from "drizzle-orm"
import type { StoreSettings } from "~/lib/settings"
import { db, schema } from "./db"

export interface TrackingResult {
  status: string
  etaMs: number | null
  deliveredAt: number | null
}

const EASYPOST_CARRIER: Record<string, string> = { usps: "USPS", ups: "UPS", fedex: "FedEx", dhl: "DHLExpress" }

/** Ask the configured tracking provider for live status. Returns null when no provider is set up. */
export async function fetchTracking(
  settings: StoreSettings,
  carrier: string | null,
  number: string | null,
): Promise<TrackingResult | null> {
  if (!number || !flags.liveTracking || settings.tracking.provider === "none") return null
  if (settings.tracking.provider === "easypost") {
    const key = (env as { EASYPOST_API_KEY?: string }).EASYPOST_API_KEY
    if (!key) throw new Error("EASYPOST_API_KEY is not set")
    const res = await fetch("https://api.easypost.com/v2/trackers", {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${key}:`)}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        tracker: { tracking_code: number, carrier: carrier ? EASYPOST_CARRIER[carrier] : undefined },
      }),
    })
    if (!res.ok) throw new Error(`EasyPost ${res.status}: ${await res.text()}`)
    const t = (await res.json()) as {
      status: string
      est_delivery_date: string | null
      tracking_details?: Array<{ status: string; datetime: string }>
    }
    const delivered = t.tracking_details?.findLast?.((d) => d.status === "delivered")
    return {
      status: t.status.replace(/_/g, " "),
      etaMs: t.est_delivery_date ? Date.parse(t.est_delivery_date) : null,
      deliveredAt: t.status === "delivered" ? (delivered ? Date.parse(delivered.datetime) : Date.now()) : null,
    }
  }
  return null
}

/** Refresh one order's tracking and mark it delivered when the carrier says so. */
export async function refreshOrderTracking(settings: StoreSettings, orderId: number) {
  const d = db()
  const [o] = await d.select().from(schema.orders).where(eq(schema.orders.id, orderId))
  if (!o) return null
  const result = await fetchTracking(settings, o.trackingCarrier, o.trackingNumber)
  if (!result) return null
  const patch: Partial<typeof schema.orders.$inferInsert> = {
    trackingStatus: result.status,
    trackingEta: result.etaMs,
    trackingCheckedAt: Date.now(),
  }
  if (result.deliveredAt && o.status === "shipped") {
    patch.status = "delivered"
    patch.deliveredAt = result.deliveredAt
    await d.insert(schema.orderEvents).values({ orderId, type: "delivered", message: "Carrier reports delivered" })
  }
  await d.update(schema.orders).set(patch).where(eq(schema.orders.id, orderId))
  return { ...result, becameDelivered: patch.status === "delivered" }
}
