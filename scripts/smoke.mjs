// End-to-end smoke test against a running dev server (npm run dev), on a phone-size screen.
// Usage: node scripts/smoke.mjs [baseUrl] [screenshotDir]
// Expects a fresh local database (no admin yet) with the seed products loaded.
import { createRequire } from "node:module"

// Uses whatever Playwright is installed (globally in CI images, or `npm i -D playwright`).
const require = createRequire(import.meta.url)
const { chromium, devices } = require("playwright")

const BASE = process.argv[2] ?? "http://localhost:3000" // must match APP_URL for passkeys
const SHOTS = process.argv[3] ?? "/tmp/shots"
const browser = await chromium.launch()
// A US time zone, not UTC, so server/browser date mismatches (hydration errors) show up here.
const phone = { ...devices["iPhone 13"], timezoneId: "America/Chicago" }
const pageErrors = []
const log = (...a) => console.log("•", ...a)

async function shot(page, name) {
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false })
}

async function go(page, url) {
  await page.goto(url)
  await page.waitForLoadState("networkidle")
}

async function passAgeGate(page) {
  await page.waitForLoadState("networkidle") // wait for hydration so the click is handled
  const btn = page.getByRole("button", { name: /or older/ })
  if (await btn.isVisible().catch(() => false)) {
    await btn.click()
    await btn.waitFor({ state: "hidden" })
  }
}

// --- Admin setup ---
const admin = await browser.newContext(phone)
const a = await admin.newPage()
a.on("pageerror", (e) => pageErrors.push(`admin: ${e.message}`))
await go(a, `${BASE}/`)
await shot(a, "01-age-gate")
await passAgeGate(a)
await shot(a, "02-landing")
await go(a, `${BASE}/login`)
await a.waitForURL(/setup/)
await a.waitForLoadState("networkidle")
await a.getByLabel("Your name").fill("Store Owner")
await a.getByLabel("Email", { exact: true }).fill("owner@example.com")
await a.getByLabel("Password").fill("password123")
await a.getByRole("button", { name: "Create owner account" }).click()
await a.waitForURL(/\/admin$/)
log("admin created")
// Offered a passkey after sign-in: save one with a virtual authenticator.
const cdp = await admin.newCDPSession(a)
await cdp.send("WebAuthn.enable")
await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
})
await a.getByRole("button", { name: "Add a passkey" }).click()

await a.getByRole("button", { name: "Add a passkey" }).waitFor({ state: "hidden" })
await go(a, `${BASE}/account`)
await a.getByText("Added ").first().waitFor()
await shot(a, "03b-account-passkeys")
log("passkey saved")
// Sign out and back in with the passkey.
await admin.clearCookies()
await go(a, `${BASE}/login`)
await passAgeGate(a)
// The virtual authenticator may answer the page's passkey autofill on its own; otherwise tap the button.
await Promise.race([
  a.waitForURL(/\/admin$/),
  a.getByRole("button", { name: "Sign in with a passkey" }).click().then(() => a.waitForURL(/\/admin$/)),
])
log("signed in with passkey")
await shot(a, "03-admin-dashboard-empty")

// Invite a customer with 10% off.
await go(a, `${BASE}/admin/customers`)
await a.getByRole("button", { name: "Invite customer" }).click()
await a.getByLabel("Name", { exact: true }).fill("Casey Buyer")
await a.getByLabel("Email", { exact: true }).fill("casey@example.com")
await a.getByLabel(/own % off/).fill("10")
await a.getByRole("button", { name: "Create invite" }).click()
const linkInput = a.locator("input[readonly]")
await linkInput.waitFor()
const invite = await linkInput.inputValue()
log("invite link", invite)
await shot(a, "04-invite")

// Discount code: 5 dollars off, stackable.
await go(a, `${BASE}/admin/discounts`)
await a.getByRole("button", { name: "New code" }).click()
await a.getByLabel("Code", { exact: true }).fill("WELCOME5")
await a.getByText("$ off", { exact: true }).click()
await a.getByLabel("Dollars off").fill("5")
await shot(a, "04b-discount-form")
// The label has an enlarged touch target over the switch, so Playwright needs force.
await a.getByRole("switch", { name: /Stack with customer pricing/ }).click({ force: true })
await a.getByRole("button", { name: "Save code" }).click()
await a.getByText("WELCOME5").first().waitFor()
log("discount created")

// --- Customer ---
const cust = await browser.newContext(phone)
const c = await cust.newPage()
c.on("pageerror", (e) => pageErrors.push(`customer: ${e.message}`))
await go(c, invite.replace(/^https?:\/\/[^/]+/, BASE))
await passAgeGate(c)
await c.getByLabel("Password", { exact: true }).fill("password123")
await c.getByLabel("Confirm password").fill("password123")
await c.getByRole("checkbox", { name: /agree to the/ }).click({ force: true })
await shot(c, "05-accept-invite")
await c.getByRole("button", { name: /Set password/ }).click()
// Offered a passkey after the invite; skip it here (headless browsers have no authenticator).
await c.getByRole("button", { name: "Not now" }).click()
await c.waitForURL(`${BASE}/`)
await c.getByText("Semaglutide").first().waitFor()
await shot(c, "06-catalog")

await c.getByLabel("Search products").fill("bpc")
await c.getByRole("button", { name: "More BPC-157 10mg" }).click()
await c.getByRole("button", { name: "More BPC-157 10mg" }).click()
await c.getByLabel("Search products").fill("tirz")
await c.getByRole("radio", { name: "Tirzepatide 30mg" }).click()
await c.getByRole("button", { name: "More Tirzepatide 30mg" }).click()
await shot(c, "07-catalog-with-cart")
await c.getByRole("link", { name: "Review order" }).click()
await c.waitForURL(/checkout/)
await c.getByText("Place order").waitFor()
await c.getByLabel("Discount code").fill("welcome5")
await c.getByRole("button", { name: "Apply" }).click()
await c.getByLabel("Code applied").waitFor()
await c.getByLabel("Street address").fill("123 Main St")
await c.getByLabel("City").fill("Milwaukee")
await c.getByLabel("State").fill("WI")
await c.getByLabel("ZIP").fill("53202")
await c.getByRole("checkbox", { name: /research use only/ }).click({ force: true })
await shot(c, "08-checkout")
const totalText = await c.getByRole("button", { name: /Place order/ }).innerText()
log("checkout button:", totalText)
await c.getByRole("button", { name: /Place order/ }).click()
await c.waitForURL(/\/orders\/S-/)
await shot(c, "09-order-placed")
const orderNumber = c.url().match(/S-\d+/)[0]
log("order placed", orderNumber)

// --- Admin marks paid and ships ---
await go(a, `${BASE}/admin/orders`)
await a.getByText(orderNumber).click()
await a.getByRole("button", { name: "Mark paid" }).click()
await a.getByRole("button", { name: "Mark paid" }).last().click()
await a.getByText("Payment received").first().waitFor()
await a.getByRole("button", { name: /Add tracking/ }).click()
await a.getByLabel("Tracking number or link").fill("9400111899223856925171")
await a.getByRole("button", { name: "Save tracking" }).click()
await a.getByText("Open carrier page").waitFor()
await shot(a, "10-admin-order")
await go(a, `${BASE}/admin`)
await a.getByText("Profit by day").waitFor()
await shot(a, "11-admin-dashboard")
await go(a, `${BASE}/admin/products`)
await shot(a, "12-admin-products")

await go(c, `${BASE}/account/orders/${orderNumber}`)
await c.getByRole("link", { name: "Track package" }).waitFor()
await shot(c, "13-customer-order-shipped")

// --- Discount codes never block an order ---
async function fillCart() {
  await go(c, `${BASE}/`)
  await c.getByLabel("Search products").fill("bpc")
  await c.getByRole("button", { name: "More BPC-157 10mg" }).click()
  await c.getByRole("link", { name: "Review order" }).click()
  await c.waitForURL(/checkout/)
  await c.getByRole("checkbox", { name: /research use only/ }).click({ force: true })
}
const place = c.getByRole("button", { name: /Place order/ })

// A code that isn't accepted: the order goes through without it.
await fillCart()
await c.getByLabel("Discount code").fill("nope")
await c.getByRole("button", { name: "Apply" }).click()
await c.getByText("That code isn't valid.").waitFor()
await shot(c, "14-code-rejected")
await place.click()
await c.waitForURL(/\/orders\/S-/)
log("order placed with a rejected code")

// A code that stops working after it was applied: the higher total shows first, then the order goes through.
await fillCart()
await c.getByLabel("Discount code").fill("welcome5")
await c.getByRole("button", { name: "Apply" }).click()
await c.getByLabel("Code applied").waitFor()
const withCode = await place.innerText()
await go(a, `${BASE}/admin/discounts`)
await a.getByText("WELCOME5").first().click()
await a.getByRole("switch", { name: "Active" }).click({ force: true })
await a.getByRole("button", { name: "Save code" }).click()
await a.getByText("Off", { exact: true }).waitFor()
await place.click()
await c.getByText(/The total no longer includes it/).waitFor()
await c.getByLabel("Code applied").waitFor({ state: "hidden" })
const withoutCode = await place.innerText()
if (withoutCode === withCode) throw new Error(`total didn't change: ${withCode}`)
await shot(c, "15-code-stopped")
await place.click()
await c.waitForURL(/\/orders\/S-/)
log("order placed after its code stopped working:", withCode, "->", withoutCode)

// --- My Account holds the orders and sign-out; links from before it did still land there ---
await go(c, `${BASE}/orders/${orderNumber}`)
await c.waitForURL(`${BASE}/account/orders/${orderNumber}`)
await go(c, `${BASE}/orders`)
await c.waitForURL(`${BASE}/account`)
await c.getByRole("link", { name: new RegExp(orderNumber) }).waitFor()
await shot(c, "16-my-account")
await c.getByRole("button", { name: "Sign out" }).click()
await c.waitForURL(/\/login/)
log("My Account shows orders and signs out")

await browser.close()
if (pageErrors.length) {
  console.error("page errors:\n" + pageErrors.join("\n"))
  process.exit(1)
}
log("smoke test passed")
