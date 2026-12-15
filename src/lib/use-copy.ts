import { useRouteContext } from "@tanstack/react-router"
import type { SiteCopy } from "./copy"

/** The store's customer-facing text (Admin > Settings > Copy), from the root loader. */
export function useCopy(): SiteCopy {
  return useRouteContext({ from: "__root__", select: (c) => c.viewer.copy })
}

/** Label for a status: the admin's wording for order statuses, built-in labels for the rest. */
export function useStatusLabel(fallback: Record<string, string>): (status: string) => string {
  const copy = useCopy()
  return (status) => (copy as Record<string, string>)[`status.${status}`] ?? fallback[status] ?? status
}
