// UI audit: loads every main page as admin, customer and visitor at 390 and 1440 px (touch on the
// phone size), optionally on a throttled 3G connection, and reports layout shift (CLS and the
// elements that moved), LCP, horizontal overflow, page errors, small tap targets and unlabeled controls.
// Full-page screenshots and report.json go to the output folder.
//
// Usage (after scripts/smoke.mjs has created the accounts and order S-1001):
//   NODE_PATH=$(npm root -g) node scripts/ui-audit.mjs /tmp/audit [slow]
//   ONLY=/,/checkout WIDTHS=390 ... to narrow it. Use a production build (vite build && vite preview)
//   for the slow run; the dev server's unbundled modules take minutes on 3G.
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const BASE = "http://localhost:3000"
const OUT = process.argv[2]; const SLOW = process.argv[3] === "slow"
const fs = await import("node:fs"); fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
async function login(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addCookies([{ name: "santora_age_ok", value: "1", url: BASE }])
  const p = await ctx.newPage()
  await p.goto(BASE + "/login"); await p.waitForLoadState("networkidle")
  const gate = p.getByRole("button", { name: /or older/ }); if (await gate.isVisible().catch(()=>false)) await gate.click()
  await p.getByLabel("Email", { exact: true }).fill(email)
  await p.getByLabel("Password", { exact: true }).fill("password123")
  await p.getByRole("button", { name: /^Sign in$/ }).click()
  await p.waitForURL((u) => !u.pathname.startsWith("/login"))
  const st = await ctx.storageState(); await ctx.close(); return st
}
const adminState = await login("owner@example.com")
const custEmail = process.env.CUST ?? "casey@example.com"
const custState = await login(custEmail)
const ONLY = process.env.ONLY?.split(",")
let pages = [
  ["anon", "/login"], ["anon", "/terms"],
  ["cust", "/"], ["cust", "/checkout"], ["cust", "/account"], ["cust", "/account/orders/S-1001"],
  ["admin", "/admin"], ["admin", "/admin/orders"], ["admin", "/admin/orders/1"], ["admin", "/admin/orders/new"],
  ["admin", "/admin/products"], ["admin", "/admin/customers"], ["admin", "/admin/discounts"], ["admin", "/admin/settings"],
]
if (ONLY) pages = pages.filter(([, p]) => ONLY.includes(p))
const WIDTHS = process.env.WIDTHS?.split(",").map(Number) ?? [390, 1440]
const report = []
for (const width of WIDTHS) for (const [who, path] of pages) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, hasTouch: width === 390, isMobile: width === 390,
    storageState: who === "admin" ? adminState : who === "cust" ? custState : undefined })
  await ctx.addCookies([{ name: "santora_age_ok", value: "1", url: BASE }])
  const p = await ctx.newPage()
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text()))
  if (SLOW) { const c = await ctx.newCDPSession(p); await c.send("Network.enable"); await c.send("Network.setCacheDisabled", { cacheDisabled: true })
    await c.send("Network.emulateNetworkConditions", { offline: false, latency: 300, downloadThroughput: 750*1024/8, uploadThroughput: 250*1024/8 }) }
  await p.addInitScript(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) {
    if (k.startsWith("santora-passkey-prompt")) return "1"
    if (k.startsWith("santora-cart-") && !sessionStorage.getItem("cartset")) { sessionStorage.setItem("cartset", "1"); return JSON.stringify({ quantities: { 1: 2, 5: 1 }, code: "" }) }
    return g.call(this, k) } })
  await p.addInitScript(() => { window.__lcp = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime }).observe({ type: "largest-contentful-paint", buffered: true }); window.__shifts = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ v: e.value, t: Math.round(e.startTime), nodes: (e.sources||[]).map(s => s.node ? (s.node.id ? "#"+s.node.id : s.node.nodeName + "." + String(s.node.className||"").slice(0,60)) + " " + (s.node.textContent||"").slice(0,40) : "?") }) }).observe({ type: "layout-shift", buffered: true }) })
  const t0 = Date.now()
  await p.goto(BASE + path, { timeout: 90000 }); await p.waitForLoadState("networkidle", { timeout: 90000 }); await p.waitForTimeout(800)
  const info = await p.evaluate(() => ({ shifts: window.__shifts, cls: window.__shifts.reduce((a, s) => a + s.v, 0),
    overflowX: document.documentElement.scrollWidth > innerWidth, sw: document.documentElement.scrollWidth,
    lcp: window.__lcp,
    smallTargets: [...document.querySelectorAll("button,a,input,[role=radio],[role=checkbox],select")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && innerWidth < 500 && (r.height < 24 || r.width < 24) }).map(e => (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 30)).slice(0, 10),
    unlabeled: [...document.querySelectorAll("button,a,input,select,textarea")].filter(e => !(e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || (e.labels && e.labels.length) || e.textContent.trim() || e.getAttribute("title") || e.type === "hidden")).map(e => e.outerHTML.slice(0, 100)).slice(0, 5),
  }))
  const name = `${width}-${who}${path.replaceAll("/", "_")}`
  await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true })
  report.push({ name, ms: Date.now() - t0, errs, ...info })
  await ctx.close()
}
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1))
for (const r of report) console.log(r.name, "cls=" + r.cls.toFixed(3), r.cls > 0.001 ? JSON.stringify(r.shifts.map(x => [x.v.toFixed(3), x.t, x.nodes.join(";")])) : "", r.overflowX ? "OVERFLOW " + r.sw : "", r.errs.length ? "ERR " + r.errs.join(" | ").slice(0, 200) : "", r.smallTargets.length ? "small:" + r.smallTargets.join(",") : "", r.unlabeled.length ? "UNLAB " + r.unlabeled.join(" ") : "")
await browser.close()
