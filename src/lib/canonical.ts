/** Where the site lived before it had its own domain. Old links and bookmarks still point there. */
const OLD_HOST = "santora.southouterspace.workers.dev"

/**
 * The same page on the site's main address when a visitor arrives at www or the old address, else null.
 * Sign-in, passkeys and cookies only work on one address, so every visit has to end up there.
 */
export function canonicalRedirect(requestUrl: string, appUrl: string | undefined): string | null {
  if (!appUrl) return null
  const url = new URL(requestUrl)
  const main = new URL(appUrl)
  if (url.hostname === main.hostname) return null
  if (url.hostname !== OLD_HOST && url.hostname !== `www.${main.hostname}`) return null
  return `${main.origin}${url.pathname}${url.search}`
}
