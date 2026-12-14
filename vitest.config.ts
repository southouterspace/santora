import { defineConfig } from "vitest/config"

// Unit tests cover pure logic only, so skip the Cloudflare/TanStack plugins in vite.config.ts.
export default defineConfig({ test: { include: ["tests/**/*.test.ts"] } })
