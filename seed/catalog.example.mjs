// Sample catalog so the app runs without the private one. Prices and costs here are made up.
// The real catalog lives in seed/catalog.private.mjs, which is gitignored (it holds supplier costs
// and payment details). Ask the project owner for it, or enter products in Admin > Products.

const P = (category, name, strength, list, cost, description = null) => ({ category, name, strength, list, cost, description })

export const store = {
  notifyEmail: "",
  supportEmail: "",
  payment: { zellePhone: "", zelleEmail: "", venmoHandle: "", instructions: "Put your order number in the payment note. Your order ships once payment is received." },
}

export const products = [
  P("Weight management", "Semaglutide", "10mg", 55, 20),
  P("Weight management", "Tirzepatide", "10mg", 55, 20),
  P("Weight management", "Tirzepatide", "30mg", 75, 30),
  P("Recovery & repair", "BPC-157", "10mg", 35, 15),
  P("Recovery & repair", "TB-500", "10mg", 45, 20),
  P("Supplies", "Bacteriostatic water", "10ml", 15, 5),
]
