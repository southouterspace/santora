import { env } from "cloudflare:workers"
import { parseFlags } from "~/lib/flags"

export const flags = parseFlags((env as { FEATURE_FLAGS?: string }).FEATURE_FLAGS)
