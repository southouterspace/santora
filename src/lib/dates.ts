// Dates render the same on the server (UTC) and in the browser (any time zone): always en-US, always
// in the store's time zone from Settings. Formatting with the browser's own zone made server and
// client text differ, which broke hydration for anyone outside UTC.
import { useRouteContext } from "@tanstack/react-router"

const KINDS = {
  /** Dec 14, 2026 */
  date: { month: "short", day: "numeric", year: "numeric" },
  /** Dec 14, 8:39 PM */
  short: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
  /** Dec 14, 2026, 8:39 PM */
  dateTime: { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" },
  /** Mon, Dec 14 */
  weekday: { weekday: "short", month: "short", day: "numeric" },
} satisfies Record<string, Intl.DateTimeFormatOptions>
export type DateKind = keyof typeof KINDS

const cache = new Map<string, Intl.DateTimeFormat>()
function formatter(kind: DateKind, timeZone: string) {
  const key = `${kind}|${timeZone}`
  let f = cache.get(key)
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-US", { ...KINDS[kind], timeZone })
    } catch {
      f = new Intl.DateTimeFormat("en-US", { ...KINDS[kind], timeZone: "America/Chicago" }) // bad zone in Settings
    }
    cache.set(key, f)
  }
  return f
}

export function formatDate(ms: number, timeZone: string, kind: DateKind = "date"): string {
  // ICU versions disagree on the space before AM/PM (U+202F or a plain space); pick one so the
  // server's text always matches the browser's.
  return formatter(kind, timeZone).format(ms).replace(/[\u202f\u2009\u00a0]/g, " ")
}

export function useStoreTimeZone(): string {
  return useRouteContext({ from: "__root__", select: (c) => c.viewer.store.timezone })
}

/** formatDate bound to the store's time zone. */
export function useFormatDate() {
  const timeZone = useStoreTimeZone()
  return (ms: number, kind: DateKind = "date") => formatDate(ms, timeZone, kind)
}

/** Parts of a timestamp's calendar date in a time zone. */
export function zonedParts(ms: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(ms)
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return { y: n("year"), m: n("month"), d: n("day"), h: n("hour"), min: n("minute"), s: n("second") }
}

/** Epoch ms of local midnight on y-m-d (month 1-12, overflow allowed) in a time zone. */
export function zonedMidnight(y: number, m: number, d: number, timeZone: string): number {
  const guess = Date.UTC(y, m - 1, d)
  const offsetAt = (ms: number) => {
    const p = zonedParts(ms, timeZone)
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000
  }
  const first = guess - offsetAt(guess)
  return guess - offsetAt(first) // second pass settles DST changes
}

/** yyyy-mm-dd of a timestamp in a time zone (for <input type="date">). */
export function toDateInput(ms: number | null, timeZone: string): string {
  if (!ms) return ""
  const p = zonedParts(ms, timeZone)
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`
}

/** A yyyy-mm-dd from <input type="date"> as a timestamp in a time zone: start of that day, or its last millisecond. */
export function fromDateInput(s: string, timeZone: string, endOfDay = false): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  return endOfDay ? zonedMidnight(y, mo, d + 1, timeZone) - 1 : zonedMidnight(y, mo, d, timeZone)
}
