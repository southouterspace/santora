// Products are stored one row per option (e.g. Tirzepatide 10mg, 20mg, ...): each row keeps its
// own list price, cost, stock and customer prices. Rows with the same name show as one product.

/** "Size" when every option is a volume (ml), otherwise "Strength". */
export function defaultOptionLabel(options: string[]): string {
  const values = options.map((o) => o.trim()).filter(Boolean)
  if (values.length > 0 && values.every((o) => /\d\s*ml$/i.test(o))) return "Size"
  return "Strength"
}

export function groupKey(name: string): string {
  return name.trim().toLowerCase()
}

/** What grouping needs from a product row. */
interface OptionRow {
  name: string
  strength: string
  category: string
  description: string | null
  optionLabel?: string | null
}

export interface Grouped<T> extends Pick<OptionRow, "name" | "category" | "description"> {
  key: string
  optionLabel: string
  variants: T[]
}

/** Group option rows into products, keeping the order of each product's first row. */
export function groupVariants<T extends OptionRow>(rows: T[]): Grouped<T>[] {
  const groups = new Map<string, Grouped<T>>()
  for (const r of rows) {
    const key = groupKey(r.name)
    let g = groups.get(key)
    if (!g) {
      g = { key, name: r.name, category: r.category, description: r.description, optionLabel: "", variants: [] }
      groups.set(key, g)
    }
    g.variants.push(r)
    if (!g.description && r.description) g.description = r.description
  }
  for (const g of groups.values()) {
    const explicit = g.variants.find((v) => v.optionLabel?.trim())?.optionLabel?.trim()
    g.optionLabel = explicit || defaultOptionLabel(g.variants.map((v) => v.strength))
  }
  return [...groups.values()]
}

export type BottleKind = "small" | "large" | "pen"

/** Which picture a product gets: the auto-injector, a large vial for liquids (mg/ml, or 10ml and up), or the standard vial. */
export function bottleKind(name: string, options: string[]): BottleKind {
  if (/injector/i.test(name)) return "pen"
  return options.some((o) => /\/\s*ml$/i.test(o.trim()) || /^\d{2,}\s*ml$/i.test(o.trim())) ? "large" : "small"
}

/** Product name as printed on the bottle: sales notes such as "(bulk available)" are left off, acronyms are kept. */
export function bottleName(name: string): string {
  return name.replace(/\s*\([^)]*\s[^)]*\)\s*$/, "").trim()
}
