import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/account")({
  beforeLoad: ({ context }) => {
    if (!context.viewer.user) throw redirect({ to: "/login" })
  },
  component: Outlet,
})
