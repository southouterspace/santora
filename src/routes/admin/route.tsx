import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/admin")({
  beforeLoad: ({ context }) => {
    if (!context.viewer.user) throw redirect({ to: "/login" })
    if (context.viewer.user.role !== "admin") throw redirect({ to: "/" })
  },
  component: AdminLayout,
})

const NAV = [
  { to: "/admin", label: "Dashboard", exact: true },
  { to: "/admin/orders", label: "Orders" },
  { to: "/admin/products", label: "Products" },
  { to: "/admin/customers", label: "Customers" },
  { to: "/admin/discounts", label: "Discounts" },
  { to: "/admin/settings", label: "Settings" },
] as const

function AdminLayout() {
  return (
    <div>
      <nav className="sticky top-14 z-30 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 [scrollbar-width:none]">
          {NAV.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              activeOptions={{ exact: "exact" in n }}
              className="shrink-0 border-b-2 border-transparent px-3 py-3 text-sm whitespace-nowrap text-gray-600"
              activeProps={{ className: "border-brand-700! font-semibold text-gray-900" }}
            >
              {n.label}
            </Link>
          ))}
        </div>
      </nav>
      <div className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </div>
    </div>
  )
}
