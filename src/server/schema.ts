import { sql } from "drizzle-orm"
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core"

// All money is stored as integer cents. All timestamps are epoch milliseconds.

const now = sql`(unixepoch() * 1000)`

export const tiers = sqliteTable("tiers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  // Percent off list price for every customer in this tier, e.g. 10 = 10% off.
  percentOff: real("percent_off").notNull().default(0),
  createdAt: integer("created_at").notNull().default(now),
})

// ---------- Auth (Better Auth core + admin + passkey plugins) ----------
// Property names must match Better Auth's field names. Store-specific columns are
// declared as additionalFields in server/better-auth.ts.

const ts = (name: string) => integer(name, { mode: "timestamp_ms" })

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull().default(""),
    email: text("email").notNull().unique(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    image: text("image"),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
    // admin plugin
    role: text("role").notNull().default("customer"), // "admin" | "customer"
    banned: integer("banned", { mode: "boolean" }).default(false),
    banReason: text("ban_reason"),
    banExpires: ts("ban_expires"),
    // store fields
    phone: text("phone"),
    // invited: has an invite link but no password yet. pending: signed up, waiting for approval.
    status: text("status").notNull().default("active"), // invited | pending | active | disabled
    tierId: integer("tier_id").references(() => tiers.id, { onDelete: "set null" }),
    // Customer-level percent off list. Overrides the tier when set.
    percentOff: real("percent_off"),
    notes: text("notes"),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    city: text("city"),
    state: text("state"),
    postalCode: text("postal_code"),
    termsAcceptedAt: integer("terms_accepted_at"),
    lastLoginAt: integer("last_login_at"),
  },
  (t) => [index("users_role_idx").on(t.role)],
)

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    impersonatedBy: text("impersonated_by"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
)

export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
)

export const verifications = sqliteTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().default(now),
    updatedAt: ts("updated_at").notNull().default(now),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
)

export const passkeys = sqliteTable(
  "passkeys",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull(),
    transports: text("transports"),
    createdAt: ts("created_at"),
    aaguid: text("aaguid"),
  },
  (t) => [index("passkeys_user_idx").on(t.userId), index("passkeys_credential_idx").on(t.credentialID)],
)

// Store invite links (first password). Password resets use Better Auth's own flow.
export const authTokens = sqliteTable("auth_tokens", {
  id: text("id").primaryKey(), // SHA-256 of the emailed token
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["invite"] }).notNull(),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
  createdAt: integer("created_at").notNull().default(now),
})

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    strength: text("strength").notNull().default(""),
    // Label for the option picker when several rows share a name, e.g. "Strength" or "Size".
    // Null = worked out from the options (ml values → "Size", otherwise "Strength").
    optionLabel: text("option_label"),
    category: text("category").notNull().default("Other"),
    description: text("description"),
    sku: text("sku"),
    listPriceCents: integer("list_price_cents").notNull(),
    // What the store pays the supplier. Null when unknown; profit reports flag those lines.
    costCents: integer("cost_cents"),
    // Null = not tracked (unlimited). Only used when inventory tracking is on in settings.
    stock: integer("stock"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [index("products_active_idx").on(t.active)],
)

export const customerPrices = sqliteTable(
  "customer_prices",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    // Exactly one of these is set. A fixed price wins over any percent.
    fixedPriceCents: integer("fixed_price_cents"),
    percentOff: real("percent_off"),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
)

export const discountCodes = sqliteTable("discount_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(), // stored upper-case
  description: text("description"),
  type: text("type", { enum: ["percent", "fixed", "free_shipping"] }).notNull(),
  // Percent off (type=percent) or cents off (type=fixed). Ignored for free_shipping.
  value: real("value").notNull().default(0),
  minSubtotalCents: integer("min_subtotal_cents"),
  startsAt: integer("starts_at"),
  expiresAt: integer("expires_at"),
  maxUses: integer("max_uses"),
  maxUsesPerCustomer: integer("max_uses_per_customer"),
  // true: applies on top of the customer's special pricing.
  // false: computed from list prices, and the customer gets whichever total is lower.
  stackable: integer("stackable", { mode: "boolean" }).notNull().default(false),
  // JSON arrays of ids. Empty = no restriction.
  productIds: text("product_ids", { mode: "json" })
    .$type<number[]>()
    .notNull()
    .default(sql`'[]'`),
  customerIds: text("customer_ids", { mode: "json" })
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'`),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").notNull().default(now),
})

export const ORDER_STATUSES = [
  "draft",
  "awaiting_payment",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const orders = sqliteTable(
  "orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderNumber: text("order_number").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    status: text("status", { enum: ORDER_STATUSES })
      .notNull()
      .default("awaiting_payment"),
    listSubtotalCents: integer("list_subtotal_cents").notNull(),
    subtotalCents: integer("subtotal_cents").notNull(), // at the customer's prices
    discountCode: text("discount_code"),
    discountCents: integer("discount_cents").notNull().default(0),
    shippingCents: integer("shipping_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    costCents: integer("cost_cents").notNull().default(0), // product cost snapshot
    shippingCostCents: integer("shipping_cost_cents").notNull().default(0), // what the store paid to ship
    refundCents: integer("refund_cents").notNull().default(0),
    paymentMethod: text("payment_method", { enum: ["zelle", "venmo"] }),
    paymentReference: text("payment_reference"),
    customerName: text("customer_name").notNull(),
    customerEmail: text("customer_email").notNull(),
    customerPhone: text("customer_phone"),
    shipAddress: text("ship_address", { mode: "json" }).$type<{
      line1: string
      line2?: string
      city: string
      state: string
      postalCode: string
    } | null>(),
    customerNote: text("customer_note"),
    adminNote: text("admin_note"),
    trackingCarrier: text("tracking_carrier"),
    trackingNumber: text("tracking_number"),
    trackingUrl: text("tracking_url"),
    trackingStatus: text("tracking_status"),
    trackingEta: integer("tracking_eta"),
    trackingCheckedAt: integer("tracking_checked_at"),
    createdAt: integer("created_at").notNull().default(now),
    paidAt: integer("paid_at"),
    shippedAt: integer("shipped_at"),
    deliveredAt: integer("delivered_at"),
    cancelledAt: integer("cancelled_at"),
  },
  (t) => [
    index("orders_user_idx").on(t.userId),
    index("orders_status_idx").on(t.status),
    index("orders_paid_idx").on(t.paidAt),
  ],
)

export const orderItems = sqliteTable(
  "order_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    strength: text("strength").notNull().default(""),
    quantity: integer("quantity").notNull(),
    listPriceCents: integer("list_price_cents").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    unitCostCents: integer("unit_cost_cents"),
    // This line's share of the order discount, for per-product profit.
    discountCents: integer("discount_cents").notNull().default(0),
  },
  (t) => [index("order_items_order_idx").on(t.orderId)],
)

export const orderEvents = sqliteTable(
  "order_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    message: text("message").notNull(),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("order_events_order_idx").on(t.orderId)],
)

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
})

export type User = typeof users.$inferSelect
export type Product = typeof products.$inferSelect
export type Tier = typeof tiers.$inferSelect
export type CustomerPrice = typeof customerPrices.$inferSelect
export type DiscountCode = typeof discountCodes.$inferSelect
export type Order = typeof orders.$inferSelect
export type OrderItem = typeof orderItems.$inferSelect
export type OrderEvent = typeof orderEvents.$inferSelect
