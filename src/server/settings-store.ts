import { mergeSettings, type StoreSettings } from "~/lib/settings"
import { db, schema } from "./db"
import { flags } from "./flags"

const TTL_MS = 30_000
// Holds the resolved value, not a promise: Workers must not share pending I/O across requests.
let cached: { at: number; value: StoreSettings } | null = null

async function readSettings(): Promise<StoreSettings> {
  const rows = await db().select().from(schema.settings)
  const stored: Record<string, unknown> = {}
  for (const row of rows) stored[row.key] = row.value
  return mergeSettings(stored)
}

/** Store settings. Cached in this Worker isolate for 30 seconds (settingsCache flag) since they rarely change. */
export async function loadSettings(): Promise<StoreSettings> {
  if (!flags.settingsCache) return readSettings()
  if (!cached || Date.now() - cached.at > TTL_MS) {
    cached = { at: Date.now(), value: await readSettings() }
  }
  // Callers may mutate what they get back, so hand out a copy.
  return structuredClone(cached.value)
}

export async function saveSettings(next: StoreSettings): Promise<void> {
  const d = db()
  await d.batch(
    Object.entries(next).map(([key, value]) =>
      d
        .insert(schema.settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value } }),
    ) as never,
  )
  cached = null
}
