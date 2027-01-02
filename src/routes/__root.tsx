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
import { Logo } from "~/components/logo"
import { Btn, Modal, Toasts, cx, onRadioGroupKeyDown } from "~/components/ui"
import { CartProvider } from "~/lib/cart"
import { syncThemeColor, themeBootScript, useTheme, type ThemeChoice } from "~/lib/theme"
import { CircleUserRoundIcon, MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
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
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const user = viewer.user
  const isAdmin = user?.role === "admin"
  const inAdmin = pathname.startsWith("/admin")
  const preview = !viewer.flags.storefront && isAdmin && !inAdmin
  useEffect(() => syncThemeColor(), [preview])

  // No Shop link: the logo is the way to the shop. What's left fits on a phone, so there is no menu.
  const links = user
    ? isAdmin
      ? [{ to: "/admin", label: "Admin" }]
      : []
    : [{ to: "/login", label: "Sign in" }]

  return (
    <header className="site-header relative z-40 bg-background">
      {preview ? (
        <div className="preview-strip bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <p className="site-width flex h-7 items-center justify-center gap-2 text-xs font-medium">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-amber-500" />
            Preview Mode · hidden from customers
          </p>
        </div>
      ) : null}
      <div className="site-width flex h-14 items-center justify-between gap-3">
        <Link to="/" aria-label={viewer.store.storeName} className="shrink-0">
          <Logo />
        </Link>
        <nav className={cx("flex items-center sm:gap-1", user ? "-mr-2.5" : "-mr-3 sm:mr-0")}>
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="flex h-10 items-center rounded-2xl px-3 text-sm hover:bg-muted"
              activeProps={{ className: "font-semibold text-foreground" }}
              inactiveProps={{ className: "text-muted-foreground" }}
            >
              {l.label}
            </Link>
          ))}
          {user ? (
            <Link
              to="/account"
              aria-label="My Account"
              title="My Account"
              className="flex size-11 items-center justify-center rounded-full hover:bg-muted"
              activeProps={{ className: "text-foreground [&_svg]:stroke-[2.25]" }}
              inactiveProps={{ className: "text-muted-foreground" }}
            >
              <CircleUserRoundIcon aria-hidden strokeWidth={1.75} className="size-7" />
            </Link>
          ) : null}
        </nav>
      </div>
    </header>
  )
}

const THEMES: Array<{ value: ThemeChoice; label: string; Icon: typeof SunIcon }> = [
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
  { value: "system", label: "System", Icon: MonitorIcon },
]

/** Light / Dark / System. Render it once: it also keeps the page following the system setting. */
function ThemeSwitch() {
  const [theme, setTheme] = useTheme()
  return (
    <div role="radiogroup" aria-label="Theme" onKeyDown={onRadioGroupKeyDown} className="inline-flex shrink-0 rounded-full bg-muted p-0.5">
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
            "flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors sm:size-8",
            theme === value && "bg-background text-foreground shadow-sm",
          )}
        >
          <Icon className="size-4" />
        </button>
      ))}
    </div>
  )
}

function SiteFooter() {
  const { viewer } = Route.useRouteContext()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const inAdmin = pathname.startsWith("/admin")
  return (
    <footer className={cx(!inAdmin && "border-t border-border bg-muted/50")}>
      {/* The extra bottom padding keeps the footer clear of a pinned bar (the shop's order bar only shows below lg). */}
      <div
        className={cx(
          "site-width flex flex-col gap-4 text-xs text-muted-foreground",
          inAdmin ? "pb-6 [.has-bottom-bar_&]:pb-32" : "py-6 max-lg:[.has-bottom-bar_&]:pb-32",
        )}
      >
        <div className="flex items-center justify-between">
          {inAdmin ? null : (
            <Link to="/" aria-label={viewer.store.storeName} className="shrink-0 text-foreground">
              <Logo />
            </Link>
          )}
          <div className="ml-auto flex">
            <ThemeSwitch />
          </div>
        </div>
        {/* Admin pages only need the theme switch. */}
        {inAdmin ? null : (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="flex gap-4">
              <span>Research Use Only</span>
              <Link to="/terms" className="underline">
                Terms
              </Link>
            </p>
            <p>
              © {new Date().getFullYear()} {viewer.store.storeName}
            </p>
          </div>
        )}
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

// Better Auth's client (with passkeys) is ~50 KB; every page loads this file, but only the
// passkey prompt needs it, so fetch it then. Sign-in and account pages import it directly.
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
            if (res?.error) return setError(res.error.message ?? "Couldn't save the passkey. Try again from My Account.")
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
