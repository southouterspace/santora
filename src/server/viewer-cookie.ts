import { env } from "cloudflare:workers"
import { getCookie, setCookie } from "@tanstack/react-start/server"

// A short-lived, signed cookie that remembers who is signed in, so most requests can skip
// loading Better Auth (a large module that costs ~100 ms of CPU to start) and the session query.
// It is bound to the Better Auth session token: signing out or switching accounts replaces that
// token, which invalidates this cookie at once. Role or status changes apply within MAX_AGE_S.

export const VIEWER_COOKIE = "santora_viewer"
// 12 hours (Justin, 2026-12-23): visits are spread out, so a short window rarely hit. Placing an order
// rechecks the account in D1, so a disabled customer can browse until it expires but can't order.
const MAX_AGE_S = 12 * 60 * 60
const SESSION_COOKIES = ["__Secure-better-auth.session_token", "better-auth.session_token"]

export type ViewerClaims<U> = { u: U; pk: boolean }
type Payload<U> = ViewerClaims<U> & { t: string; exp: number }

const enc = new TextEncoder()
let keyPromise: Promise<CryptoKey> | null = null

function key() {
  keyPromise ??= crypto.subtle.importKey(
    "raw",
    enc.encode(`viewer-cookie:${(env as { BETTER_AUTH_SECRET?: string }).BETTER_AUTH_SECRET ?? "dev-secret"}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  )
  return keyPromise
}

function b64url(bytes: Uint8Array) {
  let s = ""
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function fromB64url(s: string) {
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))
}

/** The raw Better Auth session token cookie, or null when signed out. */
export function sessionToken(): string | null {
  for (const name of SESSION_COOKIES) {
    const v = getCookie(name)
    if (v) return v
  }
  return null
}

async function tokenTag(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(token))
  return b64url(new Uint8Array(digest).slice(0, 16))
}

function isHttps() {
  try {
    return new URL((env as { APP_URL?: string }).APP_URL ?? "").protocol === "https:"
  } catch {
    return false
  }
}

/** Claims from a valid viewer cookie for the current session token, or null. */
export async function readViewerCookie<U>(token: string): Promise<ViewerClaims<U> | null> {
  const raw = getCookie(VIEWER_COOKIE)
  if (!raw) return null
  const dot = raw.lastIndexOf(".")
  if (dot < 1) return null
  try {
    const body = raw.slice(0, dot)
    const ok = await crypto.subtle.verify("HMAC", await key(), fromB64url(raw.slice(dot + 1)), enc.encode(body))
    if (!ok) return null
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Payload<U>
    if (p.exp < Date.now() || p.t !== (await tokenTag(token))) return null
    return { u: p.u, pk: p.pk }
  } catch {
    return null
  }
}

export async function writeViewerCookie<U>(token: string, claims: ViewerClaims<U>) {
  const payload: Payload<U> = { ...claims, t: await tokenTag(token), exp: Date.now() + MAX_AGE_S * 1000 }
  const body = b64url(enc.encode(JSON.stringify(payload)))
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(), enc.encode(body)))
  setCookie(VIEWER_COOKIE, `${body}.${b64url(sig)}`, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps(),
    maxAge: MAX_AGE_S,
  })
}

export function clearViewerCookie() {
  if (getCookie(VIEWER_COOKIE)) setCookie(VIEWER_COOKIE, "", { path: "/", maxAge: 0 })
}
