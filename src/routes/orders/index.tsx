import { createFileRoute, redirect } from "@tanstack/react-router"

// Orders moved into My Account; old bookmarks still point here.
export const Route = createFileRoute("/orders/")({
  beforeLoad: () => {
    throw redirect({ to: "/account", replace: true })
  },
})
