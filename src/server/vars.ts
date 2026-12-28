import { env } from "cloudflare:workers"

/** Text vars and secrets by name, from the generated Env. Any of them can be unset (local dev, a secret not added yet). */
type Vars = { [K in keyof Env as Env[K] extends string ? K : never]?: string }

export const vars = env as Vars
