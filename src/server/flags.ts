import { parseFlags } from "~/lib/flags"
import { vars } from "./vars"

export const flags = parseFlags(vars.FEATURE_FLAGS)
