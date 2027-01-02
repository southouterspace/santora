// Store settings that the admin can change without a deploy. Anything still undecided
// (shipping, tax, inventory, tracking, branding) lives here so it never has to be hard-coded.
import { DEFAULT_COPY, resolveCopy, type SiteCopy } from "./copy"

export type SignupMode = "invite" | "approval" | "open"
export type ShippingMode = "none" | "flat" | "free_over"
export type TrackingProvider = "none" | "easypost"

export interface StoreSettings {
  storeName: string
  tagline: string
  // Where new-order and account-request emails go.
  notifyEmail: string
  supportEmail: string
  timezone: string
  signupMode: SignupMode
  // Whether people who aren't signed in can browse products and list prices.
  publicCatalog: boolean
  payment: {
    zellePhone: string
    zelleEmail: string
    venmoHandle: string
    instructions: string
  }
  shipping: {
    mode: ShippingMode
    flatCents: number
    freeOverCents: number
    collectAddress: boolean
  }
  tax: {
    ratePercent: number
    label: string
  }
  inventory: {
    track: boolean
    hideSoldOut: boolean
  }
  tracking: {
    provider: TrackingProvider
  }
  compliance: {
    ageGate: boolean
    minAge: number
    disclaimer: string
  }
  /** Customer-facing text (Settings > Copy). Blank entries fall back to the defaults in ~/lib/copy. */
  copy: SiteCopy
}

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: "Santora Health",
  tagline: "Research compounds, simple ordering.",
  // Contact and payment details are set in Admin > Settings (or loaded by the private seed).
  notifyEmail: "",
  supportEmail: "",
  timezone: "America/Chicago",
  signupMode: "invite",
  publicCatalog: false,
  payment: {
    zellePhone: "",
    zelleEmail: "",
    venmoHandle: "",
    instructions:
      "Put your order number in the payment note. Your order ships once payment is received.",
  },
  shipping: {
    mode: "none",
    flatCents: 1500,
    freeOverCents: 20000,
    collectAddress: true,
  },
  tax: { ratePercent: 0, label: "Sales tax" },
  inventory: { track: false, hideSoldOut: false },
  tracking: { provider: "none" },
  compliance: {
    ageGate: true,
    minAge: 21,
    disclaimer:
      "All products are sold for research use only. Not for human consumption. Not intended to diagnose, treat, cure, or prevent any disease. These statements have not been evaluated by the Food and Drug Administration.",
  },
  copy: DEFAULT_COPY,
}

/** Deep-merge stored values over defaults so new settings keys always have a value. */
export function mergeSettings(stored: Partial<Record<string, unknown>>): StoreSettings {
  const out: Record<string, unknown> = structuredClone(DEFAULT_SETTINGS) as never
  for (const [key, value] of Object.entries(stored)) {
    if (!(key in out)) continue
    const base = out[key]
    if (base && typeof base === "object" && value && typeof value === "object") {
      out[key] = { ...(base as object), ...(value as object) }
    } else if (value !== undefined && value !== null) {
      out[key] = value
    }
  }
  out.copy = resolveCopy(stored.copy as Record<string, unknown> | undefined)
  return out as unknown as StoreSettings
}
