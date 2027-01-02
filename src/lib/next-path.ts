/** Where to go after signing in. Only the ChatGPT connection step is allowed, so a crafted link can't send people elsewhere. */
export const nextPath = (v: unknown): string | undefined =>
  typeof v === "string" && v.startsWith("/api/auth/oauth2/authorize?") ? v : undefined
