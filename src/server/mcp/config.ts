import { vars } from "../vars"

/** The one permission ChatGPT asks for: managing customer accounts and their prices. */
export const ACCOUNTS_SCOPE = "accounts"

/** The address people give ChatGPT. Access tokens are only good for this address. */
export function mcpUrl() {
  return `${(vars.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/mcp`
}
