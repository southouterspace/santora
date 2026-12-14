import { useEffect } from "react"

/**
 * Hides the site header while scrolling down and brings it back on any upward scroll.
 * Sets html[data-header="hidden"]; CSS moves the header and the bars that stick under it.
 */
export function useAutoHideHeader(pinned: boolean) {
  useEffect(() => {
    const root = document.documentElement
    if (pinned) {
      root.dataset.header = "shown"
      return
    }
    let lastY = window.scrollY
    let ticking = false
    const update = () => {
      ticking = false
      const y = Math.max(0, window.scrollY)
      const delta = y - lastY
      if (y < 56) root.dataset.header = "shown"
      else if (delta > 6) root.dataset.header = "hidden"
      else if (delta < -2) root.dataset.header = "shown"
      if (Math.abs(delta) > 2 || y < 56) lastY = y
    }
    const onScroll = () => {
      if (!ticking) {
        ticking = true
        requestAnimationFrame(update)
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      root.dataset.header = "shown"
    }
  }, [pinned])
}
