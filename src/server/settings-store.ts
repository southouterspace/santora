import { mergeSettings, type StoreSettings } from "~/lib/settings"
import { db, schema } from "./db"

export async function loadSettings(): Promise<StoreSettings> {
  const rows = await db().select().from(schema.settings)
  const stored: Record<string, unknown> = {}
  for (const row of rows) stored[row.key] = row.value
  return mergeSettings(stored)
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
}
