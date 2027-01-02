import { createFileRoute, redirect } from "@tanstack/react-router"

// Orders moved into My Account; links in emails already sent still point here.
export const Route = createFileRoute("/orders/$orderNumber")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/account/orders/$orderNumber", params, replace: true })
  },
})
