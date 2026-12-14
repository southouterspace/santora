const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

export function formatMoney(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "—"
  // A real minus sign (U+2212): the hyphen sits low and reads like a gap before the number.
  return usd.format(cents / 100).replace("-", "\u2212")
}

/** Parse "12", "12.5", "$1,200.00" into cents. Returns null for blank or invalid input. */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input * 100) : null
  const cleaned = input.replace(/[$,\s]/g, "").replace("\u2212", "-")
  if (cleaned === "") return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? Math.round(n * 100) : null
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return ""
  return (cents / 100).toFixed(2)
}

export function formatPercent(n: number, digits = 1): string {
  return `${n.toFixed(digits).replace(/\.0+$/, "").replace("-", "\u2212")}%`
}
