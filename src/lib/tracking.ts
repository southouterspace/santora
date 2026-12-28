// Carrier detection and public tracking links. Works with no paid service.
// Live status/ETA comes from an optional provider (see server/tracking.ts).

export const CARRIER_IDS = ["usps", "ups", "fedex", "dhl", "other"] as const
export type Carrier = (typeof CARRIER_IDS)[number]

export const CARRIERS: Record<Carrier, { name: string; url: (n: string) => string | null }> = {
  usps: {
    name: "USPS",
    url: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}`,
  },
  ups: { name: "UPS", url: (n) => `https://www.ups.com/track?tracknum=${encodeURIComponent(n)}` },
  fedex: {
    name: "FedEx",
    url: (n) => `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(n)}`,
  },
  dhl: {
    name: "DHL",
    url: (n) =>
      `https://www.dhl.com/us-en/home/tracking/tracking-express.html?submit=1&tracking-id=${encodeURIComponent(n)}`,
  },
  other: { name: "Other", url: () => null },
}

/** Best guess at the carrier from the shape of a tracking number. */
export function detectCarrier(raw: string): Carrier {
  const n = raw.replace(/\s+/g, "").toUpperCase()
  if (/^1Z[0-9A-Z]{16}$/.test(n)) return "ups"
  if (/^(94|93|92|95|94)\d{18,20}$/.test(n) || /^[A-Z]{2}\d{9}US$/.test(n)) return "usps"
  if (/^\d{20,22}$/.test(n)) return "usps"
  if (/^\d{12}$/.test(n) || /^\d{15}$/.test(n)) return "fedex"
  if (/^\d{10}$/.test(n)) return "dhl"
  return "other"
}

export function trackingUrlFor(carrier: Carrier, number: string): string | null {
  return CARRIERS[carrier]?.url(number.replace(/\s+/g, "")) ?? null
}

/** Accepts either a tracking number or a pasted carrier link. */
export function parseTrackingInput(input: string): {
  carrier: Carrier
  number: string | null
  url: string | null
} {
  const value = input.trim()
  if (/^https?:\/\//i.test(value)) {
    let carrier: Carrier = "other"
    if (/usps\.com/i.test(value)) carrier = "usps"
    else if (/ups\.com/i.test(value)) carrier = "ups"
    else if (/fedex\.com/i.test(value)) carrier = "fedex"
    else if (/dhl\./i.test(value)) carrier = "dhl"
    let number: string | null = null
    try {
      const u = new URL(value)
      number =
        u.searchParams.get("tLabels") ??
        u.searchParams.get("tracknum") ??
        u.searchParams.get("trknbr") ??
        u.searchParams.get("tracking-id") ??
        null
    } catch {
      // keep the raw link
    }
    return { carrier, number, url: value }
  }
  const carrier = detectCarrier(value)
  return { carrier, number: value.replace(/\s+/g, ""), url: trackingUrlFor(carrier, value) }
}
