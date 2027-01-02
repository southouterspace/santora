/// <reference types="vite/client" />
import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useRouter,
  useRouterState,
} from "@tanstack/react-router"
import { useEffect, useState, type ReactNode } from "react"
import { Btn, Modal, Sheet, Toasts, cx, onRadioGroupKeyDown } from "~/components/ui"
import { CartProvider } from "~/lib/cart"
import { syncThemeColor, themeBootScript, useTheme, type ThemeChoice } from "~/lib/theme"
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import { confirmAge, getViewer } from "~/server/fns/session"
import appCss from "~/styles.css?url"

export const Route = createRootRoute({
  beforeLoad: async () => ({ viewer: await getViewer() }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#ffffff" },
      { name: "robots", content: "noindex" },
      { title: "Santora Health" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
  notFoundComponent: () => (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-primary underline">
        Go home
      </Link>
    </div>
  ),
})

function RootComponent() {
  const { viewer } = Route.useRouteContext()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  // After a client-side page change the focused element is often gone, which drops keyboard users
  // back at the top of the document. Start them at the new page's content instead.
  useEffect(() => {
    const el = document.activeElement
    if (!el || el === document.body || !el.isConnected) document.getElementById("main")?.focus({ preventScroll: true })
  }, [pathname])
  return (
    <RootDocument>
      <CartProvider userId={viewer.user?.id ?? null} initial={viewer.cart}>
        <div className="flex min-h-dvh flex-col">
          <SiteHeader />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            <StorefrontGate>
              <Outlet />
            </StorefrontGate>
          </main>
          <SiteFooter />
        </div>
        <AgeGate />
        <PasskeyPrompt />
        <Toasts />
      </CartProvider>
    </RootDocument>
  )
}

// Paths that keep working while the storefront flag is off, so the owner can set up and sign in.
const ALWAYS_OPEN = ["/login", "/setup", "/reset-password", "/account-link", "/terms", "/admin", "/account"]

function StorefrontGate({ children }: { children: ReactNode }) {
  const { viewer } = Route.useRouteContext()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const open =
    viewer.flags.storefront ||
    viewer.user?.role === "admin" ||
    ALWAYS_OPEN.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  if (open) {
    return <>{children}</>
  }
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{viewer.store.storeName}</h1>
      <p className="mt-2 text-muted-foreground">{viewer.copy["shop.comingSoon"]}</p>
      {viewer.store.supportEmail ? (
        <a href={`mailto:${viewer.store.supportEmail}`} className="mt-4 inline-block text-primary underline">
          Contact us
        </a>
      ) : null}
    </div>
  )
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Sets light/dark before first paint so there is no flash of the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function SiteHeader() {
  const { viewer } = Route.useRouteContext()
  const [menuOpen, setMenuOpen] = useState(false)
  const router = useRouter()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const user = viewer.user
  const isAdmin = user?.role === "admin"
  const inAdmin = pathname.startsWith("/admin")
  const preview = !viewer.flags.storefront && isAdmin && !inAdmin
  useEffect(() => syncThemeColor(), [preview])

  const links: Array<{ to: string; label: string }> = user
    ? [
        { to: "/", label: "Shop" },
        { to: "/orders", label: "My orders" },
        { to: "/account", label: "Account" },
      ]
    : []

  async function signOut() {
    setMenuOpen(false)
    const { authClient } = await loadAuthClient()
    await authClient.signOut()
    await router.invalidate()
    router.navigate({ to: "/login" })
  }

  return (
    <header className="site-header relative z-40 border-b border-border bg-background">
      {preview ? (
        <div className="preview-strip bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <p className="mx-auto flex h-7 max-w-6xl items-center justify-center gap-2 px-4 text-xs font-medium">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-amber-500" />
            Preview Mode · hidden from customers
          </p>
        </div>
      ) : null}
      {/* Admin pages are narrower than the shop; the header follows whichever it sits on. */}
      <div className={cx("flex h-14 items-center justify-between gap-3", inAdmin ? "mx-auto max-w-6xl px-4" : "site-width")}>
        <Link to="/" className="truncate text-base font-bold tracking-tight">
          {viewer.store.storeName}
        </Link>
        <nav className="hidden items-center gap-1 sm:flex">
          {isAdmin ? <AdminLink /> : null}
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="rounded-2xl px-3 py-2 text-sm hover:bg-muted"
              activeProps={{ className: "font-semibold text-foreground" }}
              inactiveProps={{ className: "text-muted-foreground" }}
              activeOptions={{ exact: l.to === "/" }}
            >
              {l.label}
            </Link>
          ))}
          {user ? (
            <button type="button" onClick={signOut} className="rounded-2xl px-3 py-2 text-sm text-muted-foreground hover:bg-muted">
              Sign out
            </button>
          ) : (
            <Link to="/login" className="rounded-2xl px-3 py-2 text-sm font-medium text-primary hover:bg-muted">
              Sign in
            </Link>
          )}
          <ThemeSwitch compact />
        </nav>
        <div className="flex items-center gap-1 sm:hidden">
          {isAdmin ? <AdminLink /> : null}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="flex h-10 items-center rounded-2xl px-3 text-sm font-medium text-muted-foreground hover:bg-muted"
          >
            Menu
          </button>
        </div>
      </div>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen} title={user?.name || user?.email || "Menu"}>
        <nav className="flex flex-col pb-4">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              onClick={() => setMenuOpen(false)}
              className="py-3.5 text-base"
              activeProps={{ className: "font-semibold" }}
              activeOptions={{ exact: l.to === "/" }}
            >
              {l.label}
            </Link>
          ))}
          {user ? null : (
            <Link to="/login" onClick={() => setMenuOpen(false)} className="py-3.5 text-base">
              Sign in
            </Link>
          )}
          <div className="flex items-center justify-between gap-3 py-3">
            <span className="text-base">Theme</span>
            <ThemeSwitch />
          </div>
          {user ? (
            <button type="button" onClick={signOut} className="py-3.5 text-left text-base text-destructive">
              Sign out
            </button>
          ) : null}
        </nav>
      </Sheet>
    </header>
  )
}

const THEMES: Array<{ value: ThemeChoice; label: string; Icon: typeof SunIcon }> = [
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
  { value: "system", label: "System", Icon: MonitorIcon },
]

/** Light / Dark / System. Compact shows icons only (desktop header). */
function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useTheme()
  return (
    <div role="radiogroup" aria-label="Theme" onKeyDown={onRadioGroupKeyDown} className="inline-flex rounded-full bg-muted p-0.5">
      {THEMES.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          tabIndex={theme === value ? 0 : -1}
          aria-label={label}
          title={label}
          onClick={() => setTheme(value)}
          className={cx(
            "flex items-center gap-1.5 rounded-full text-sm text-muted-foreground transition-colors",
            compact ? "size-8 justify-center" : "h-9 px-3",
            theme === value && "bg-background text-foreground shadow-sm",
          )}
        >
          <Icon className="size-4" />
          {compact ? null : <span>{label}</span>}
        </button>
      ))}
    </div>
  )
}

function AdminLink() {
  return (
    <Link
      to="/admin"
      className="rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/80"
      activeProps={{ "aria-current": "page" }}
    >
      Admin
    </Link>
  )
}

function SiteFooter() {
  const { viewer } = Route.useRouteContext()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  if (pathname.startsWith("/admin")) return null
  return (
    <footer className="border-t border-border bg-muted/50">
      <div className="site-width py-6 text-xs leading-relaxed text-muted-foreground">
        <p className="font-medium text-muted-foreground">Research use only.</p>
        <p className="mt-1">{viewer.store.compliance.disclaimer}</p>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          <Link to="/terms" className="underline">
            Terms &amp; research-use policy
          </Link>
          {viewer.store.supportEmail ? (
            <a href={`mailto:${viewer.store.supportEmail}`} className="underline">
              Contact
            </a>
          ) : null}
          <span>
            © {new Date().getFullYear()} {viewer.store.storeName}
          </span>
        </p>
      </div>
    </footer>
  )
}

function AgeGate() {
  const { viewer } = Route.useRouteContext()
  const router = useRouter()
  const [accepted, setAccepted] = useState(false)
  const { ageGate, minAge } = viewer.store.compliance
  const open = ageGate && !viewer.ageConfirmed && !accepted
  return (
    <Modal
      open={open}
      dismissible={false}
      title={`Are you ${minAge} or older?`}
      description={`This site sells research compounds to qualified researchers only. You must be at least ${minAge} to enter.`}
    >
      <p className="text-xs text-muted-foreground">{viewer.store.compliance.disclaimer}</p>
      <div className={cx("mt-5 flex flex-col gap-2 sm:flex-row-reverse")}>
        <Btn
          className="w-full sm:w-auto"
          onClick={async () => {
            await confirmAge()
            setAccepted(true)
            router.invalidate()
          }}
        >
          I'm {minAge} or older
        </Btn>
        <Btn variant="secondary" className="w-full sm:w-auto" onClick={() => window.location.assign("https://www.google.com")}>
          Leave
        </Btn>
      </div>
    </Modal>
  )
}

// Better Auth's client (with passkeys) is ~50 KB; every page loads this file, but only sign-out and the
// passkey prompt need it, so fetch it then. Sign-in and account pages import it directly.
const loadAuthClient = () => import("~/lib/auth-client")

export const passkeyPromptKey = (userId: string) => `santora-passkey-prompt-${userId}`

/** After sign-in, offer a passkey once to anyone who doesn't have one yet. */
function PasskeyPrompt() {
  const { viewer } = Route.useRouteContext()
  const router = useRouter()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [hidden, setHidden] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const user = viewer.user
  useEffect(() => {
    if (!user) return
    const supported = typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined"
    const dismissed = localStorage.getItem(passkeyPromptKey(user.id)) === "1"
    setReady(supported && !dismissed)
  }, [user])
  const ageOk = !viewer.store.compliance.ageGate || viewer.ageConfirmed
  const open =
    !!user && viewer.flags.passkeys && !viewer.hasPasskey && ready && !hidden && ageOk && !pathname.startsWith("/account-link") && pathname !== "/connect"
  function dismiss() {
    if (user) localStorage.setItem(passkeyPromptKey(user.id), "1")
    setHidden(true)
  }
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && dismiss()}
      title="Sign in faster with a passkey"
      description="Use Face ID, Touch ID or your screen lock instead of a password."
    >
      {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Btn
          className="w-full sm:w-auto"
          onClick={async () => {
            setError(null)
            const { authClient } = await loadAuthClient()
            const res = await authClient.passkey.addPasskey({ name: deviceName() })
            if (res?.error) return setError(res.error.message ?? "Couldn't save the passkey. Try again from Account.")
            setHidden(true)
            await router.invalidate()
          }}
        >
          Add a passkey
        </Btn>
        <Btn variant="secondary" className="w-full sm:w-auto" onClick={dismiss}>
          Not now
        </Btn>
      </div>
    </Modal>
  )
}

export function deviceName() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent
  if (/iPhone/.test(ua)) return "iPhone"
  if (/iPad/.test(ua)) return "iPad"
  if (/Android/.test(ua)) return "Android"
  if (/Mac/.test(ua)) return "Mac"
  if (/Windows/.test(ua)) return "Windows PC"
  return "This device"
}
