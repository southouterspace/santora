import { formatMoney } from "~/lib/money"
import { paymentNote, venmoLink } from "~/lib/payment"
import type { StoreSettings } from "~/lib/settings"
import { fillCopy } from "~/lib/copy"
import type { Order, OrderItem, User } from "./schema"
import { appUrl, sendEmail } from "./email"

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

function layout(settings: StoreSettings, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#111">
<div style="max-width:560px;margin:0 auto;padding:24px">
<div style="font-weight:700;font-size:18px;margin-bottom:16px">${esc(settings.storeName)}</div>
<div style="background:#fff;border-radius:12px;padding:20px">${body}</div>
<p style="font-size:11px;color:#666;margin-top:16px">${esc(settings.compliance.disclaimer)}</p>
</div></body></html>`
}

function itemsTable(items: OrderItem[]) {
  const rows = items
    .map(
      (i) =>
        `<tr><td style="padding:6px 0">${esc(i.name)} ${esc(i.strength)}</td><td style="text-align:center">${i.quantity}</td><td style="text-align:right">${formatMoney(i.unitPriceCents * i.quantity)}</td></tr>`,
    )
    .join("")
  return `<table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="color:#666;font-size:12px;text-align:left"><th>Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows}</tbody></table>`
}

function totalsBlock(o: Order) {
  const line = (label: string, v: string, bold = false) =>
    `<tr><td style="padding:2px 0;${bold ? "font-weight:700" : ""}">${label}</td><td style="text-align:right;${bold ? "font-weight:700" : ""}">${v}</td></tr>`
  return `<table style="width:100%;font-size:14px;margin-top:12px;border-top:1px solid #eee;padding-top:8px">
${line("Subtotal", formatMoney(o.subtotalCents))}
${o.discountCents ? line(`Discount${o.discountCode ? ` (${esc(o.discountCode)})` : ""}`, `−${formatMoney(o.discountCents)}`) : ""}
${o.shippingCents ? line("Shipping", formatMoney(o.shippingCents)) : ""}
${o.taxCents ? line("Tax", formatMoney(o.taxCents)) : ""}
${line("Total", formatMoney(o.totalCents), true)}
</table>`
}

function itemsText(items: OrderItem[]) {
  return items.map((i) => `- ${i.quantity} x ${i.name} ${i.strength} = ${formatMoney(i.unitPriceCents * i.quantity)}`).join("\n")
}

function addressText(o: Order) {
  const a = o.shipAddress
  if (!a) return ""
  return [a.line1, a.line2, `${a.city}, ${a.state} ${a.postalCode}`].filter(Boolean).join("\n")
}

function payHtml(settings: StoreSettings, o: Order) {
  const p = settings.payment
  const note = paymentNote(o.orderNumber, settings.storeName)
  return `<div style="margin-top:16px;padding:12px;background:#f0f4ff;border-radius:8px;font-size:14px">
<strong>How to pay ${formatMoney(o.totalCents)}</strong><br/>
${p.venmoHandle ? `Venmo: <a href="${venmoLink(p.venmoHandle, o.totalCents, note)}">@${esc(p.venmoHandle)}</a><br/>` : ""}
${p.zellePhone || p.zelleEmail ? `Zelle: ${esc([p.zellePhone, p.zelleEmail].filter(Boolean).join(" or "))}<br/>` : ""}
Payment note: <strong>${esc(note)}</strong><br/>
<span style="color:#555">${esc(p.instructions)}</span></div>`
}

export async function sendNewOrderEmails(settings: StoreSettings, o: Order, items: OrderItem[]) {
  const adminUrl = appUrl(`/admin/orders/${o.id}`)
  const orderUrl = appUrl(`/account/orders/${o.orderNumber}`)
  const address = addressText(o)
  const vars = { orderNumber: o.orderNumber, total: formatMoney(o.totalCents) }

  await sendEmail({
    to: settings.notifyEmail,
    replyTo: o.customerEmail,
    subject: `New order ${o.orderNumber} from ${o.customerName} (${formatMoney(o.totalCents)})`,
    html: layout(
      settings,
      `<h2 style="margin:0 0 8px">New order ${esc(o.orderNumber)}</h2>
<p style="margin:0 0 12px;font-size:14px">${esc(o.customerName)} · ${esc(o.customerEmail)}${o.customerPhone ? ` · ${esc(o.customerPhone)}` : ""}<br/>
Pays by: ${o.paymentMethod === "venmo" ? "Venmo" : "Zelle"}</p>
${itemsTable(items)}${totalsBlock(o)}
${address ? `<p style="font-size:14px;white-space:pre-line"><strong>Ship to</strong><br/>${esc(address)}</p>` : ""}
${o.customerNote ? `<p style="font-size:14px"><strong>Note</strong><br/>${esc(o.customerNote)}</p>` : ""}
<p><a href="${adminUrl}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Open order</a></p>`,
    ),
    text: `New order ${o.orderNumber}\n${o.customerName} <${o.customerEmail}>${o.customerPhone ? ` ${o.customerPhone}` : ""}\nPays by: ${o.paymentMethod}\n\n${itemsText(items)}\n\nTotal: ${formatMoney(o.totalCents)}\n${address ? `\nShip to:\n${address}\n` : ""}${o.customerNote ? `\nNote: ${o.customerNote}\n` : ""}\n${adminUrl}`,
  })

  await sendEmail({
    to: o.customerEmail,
    replyTo: settings.supportEmail,
    subject: `Your ${settings.storeName} order ${o.orderNumber}`,
    html: layout(
      settings,
      `<h2 style="margin:0 0 8px">${esc(settings.copy["email.placedHeading"])}</h2>
<p style="margin:0 0 12px;font-size:14px">${esc(fillCopy(settings.copy["email.placedBody"], vars))}</p>
${itemsTable(items)}${totalsBlock(o)}${payHtml(settings, o)}
<p><a href="${orderUrl}">View your order</a></p>`,
    ),
    text: `${settings.copy["email.placedHeading"]}\n${fillCopy(settings.copy["email.placedBody"], vars)}\n\n${itemsText(items)}\n\nTotal: ${formatMoney(o.totalCents)}\n\nPay with Venmo @${settings.payment.venmoHandle} or Zelle ${[settings.payment.zellePhone, settings.payment.zelleEmail].filter(Boolean).join(" / ")}.\nPayment note: ${paymentNote(o.orderNumber, settings.storeName)}\n\n${orderUrl}`,
  })
}

export async function sendStatusEmail(settings: StoreSettings, o: Order, kind: "paid" | "shipped" | "delivered" | "cancelled") {
  const orderUrl = appUrl(`/account/orders/${o.orderNumber}`)
  const copy = {
    paid: { subject: `Payment received for ${o.orderNumber}` },
    shipped: { subject: `Order ${o.orderNumber} has shipped` },
    delivered: { subject: `Order ${o.orderNumber} was delivered` },
    cancelled: { subject: `Order ${o.orderNumber} was cancelled` },
  }[kind]
  const body = esc(fillCopy(settings.copy[`email.${kind}`], { orderNumber: o.orderNumber, total: formatMoney(o.totalCents) }))
  const tracking =
    kind === "shipped" && o.trackingUrl
      ? `<p><a href="${o.trackingUrl}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Track package</a></p>`
      : ""
  await sendEmail({
    to: o.customerEmail,
    replyTo: settings.supportEmail,
    subject: copy.subject,
    html: layout(settings, `<h2 style="margin:0 0 8px">${esc(copy.subject)}</h2><p style="font-size:14px">${body}</p>${tracking}<p><a href="${orderUrl}">View your order</a></p>`),
    text: `${fillCopy(settings.copy[`email.${kind}`], { orderNumber: o.orderNumber, total: formatMoney(o.totalCents) })}\n${kind === "shipped" && o.trackingUrl ? `Track: ${o.trackingUrl}\n` : ""}${orderUrl}`,
  })
}

export async function sendAuthEmail(
  settings: StoreSettings,
  to: string,
  name: string,
  link: string,
  kind: "invite" | "reset" | "magic",
) {
  const copy = {
    invite: {
      subject: `You're invited to ${settings.storeName}`,
      body: `Hi ${esc(name || "there")}, you've been invited to order from ${esc(settings.storeName)}. Set your password to get started. This link works for 14 days.`,
      button: "Set my password",
    },
    reset: {
      subject: `Reset your ${settings.storeName} password`,
      body: "Use this link to choose a new password. It works for 1 hour. If you didn't ask for this, ignore this email.",
      button: "Reset password",
    },
    magic: {
      subject: `Your ${settings.storeName} sign-in link`,
      body: "Tap the button to sign in. The link works once, for 15 minutes. If you didn't ask for this, ignore this email.",
      button: "Sign in",
    },
  }[kind]
  return sendEmail({
    to,
    subject: copy.subject,
    html: layout(
      settings,
      `<p style="font-size:14px">${copy.body}</p><p><a href="${link}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">${copy.button}</a></p>`,
    ),
    text: `${copy.body.replace(/<[^>]+>/g, "")}\n${link}`,
  })
}

/** Tells the store someone signed up and is waiting for approval. */
export async function sendSignupRequestEmail(settings: StoreSettings, u: Pick<User, "name" | "email" | "phone">) {
  const url = appUrl("/admin/customers")
  return sendEmail({
    to: settings.notifyEmail,
    replyTo: u.email,
    subject: `New account request from ${u.email}`,
    html: layout(
      settings,
      `<h2 style="margin:0 0 8px">New account request</h2>
<p style="margin:0 0 12px;font-size:14px">${esc(u.name)} · ${esc(u.email)}${u.phone ? ` · ${esc(u.phone)}` : ""}</p>
<p style="font-size:14px">They can't sign in or order until you approve them.</p>
<p><a href="${url}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Review request</a></p>`,
    ),
    text: `New account request\n${u.name} <${u.email}>${u.phone ? ` ${u.phone}` : ""}\nThey can't sign in or order until you approve them.\n\n${url}`,
  })
}

/** Tells a customer their account was approved. */
export async function sendApprovedEmail(settings: StoreSettings, u: Pick<User, "name" | "email">) {
  const url = appUrl("/login")
  const body = `Hi ${u.name || "there"}, your ${settings.storeName} account is approved. You can sign in and order now.`
  return sendEmail({
    to: u.email,
    replyTo: settings.supportEmail,
    subject: `Your ${settings.storeName} account is approved`,
    html: layout(
      settings,
      `<p style="font-size:14px">${esc(body)}</p><p><a href="${url}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Sign in</a></p>`,
    ),
    text: `${body}\n${url}`,
  })
}
