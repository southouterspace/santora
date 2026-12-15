// Tiny URL search-param parsers. Route search validation runs in the browser on every page, so these
// stand in for zod there (zod alone was ~80 KB of the first-load JavaScript).

type Search = Record<string, unknown>

/** A non-empty string, or undefined. */
export const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : undefined)

/** One of the allowed values, or undefined. */
export const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown): T | undefined =>
    values.includes(v as T) ? (v as T) : undefined

/** A whole number (from a number or numeric string), or undefined. */
export const int = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN
  return Number.isInteger(n) ? n : undefined
}

/** true/false (from a boolean or "true"/"false"), or undefined. */
export const bool = (v: unknown): boolean | undefined => (v === true || v === "true" ? true : v === false || v === "false" ? false : undefined)

/** Build a validateSearch function from per-key parsers. */
export function searchParams<P extends Record<string, (v: unknown) => unknown>>(parsers: P) {
  return (input: Search): { [K in keyof P]?: Exclude<ReturnType<P[K]>, undefined> } => {
    const out: Record<string, unknown> = {}
    for (const key in parsers) {
      const v = parsers[key](input[key])
      if (v !== undefined) out[key] = v
    }
    return out as never
  }
}
