import { useEffect } from "react"

const SNAP_MS = 180

/**
 * Hide-on-scroll header that tracks the finger.
 * - Scrolling down, it moves up with the page 1:1 (like an ordinary element) until it's off screen.
 * - Scrolling up, it slides back in by the same distance.
 * - When scrolling stops part-way, it snaps fully in (last moved up) or out (last moved down).
 * Height is measured, so the Preview strip scrolls out with it.
 * Rubber-band overscroll at the top or bottom is ignored, and nothing changes layout: the header
 * only translates, and the bars that stick under it follow through --header-shift on <html>.
 */
export function useAutoHideHeader(pinned: boolean) {
  useEffect(() => {
    const root = document.documentElement
    const set = (px: number) => root.style.setProperty("--header-shift", `${px}px`)
    if (pinned) {
      set(0)
      return
    }

    const clampY = () => {
      const max = Math.max(0, root.scrollHeight - window.innerHeight)
      return Math.min(Math.max(0, window.scrollY), max)
    }
    const header = document.querySelector<HTMLElement>(".site-header")
    // Header height (with the Preview strip when it shows) plus its bottom border.
    let HEADER_H = header?.offsetHeight ?? 57
    root.style.setProperty("--header-h", `${HEADER_H}px`)
    const ro = header
      ? new ResizeObserver(() => {
          HEADER_H = header.offsetHeight
          root.style.setProperty("--header-h", `${HEADER_H}px`)
          shift = Math.min(shift, HEADER_H)
          set(shift)
        })
      : null
    if (header) ro?.observe(header)
    let lastY = clampY()
    let shift = Math.min(HEADER_H, lastY)
    let lastDir: 1 | -1 = 1
    let frame = 0
    let idle = 0
    let snapEnd = 0
    set(shift)

    const snap = () => {
      if (shift <= 0 || shift >= HEADER_H) return
      const y = clampY()
      if (y < HEADER_H) return // near the top it stays where the page puts it
      shift = lastDir < 0 ? 0 : HEADER_H
      root.classList.add("header-snapping")
      set(shift)
      clearTimeout(snapEnd)
      snapEnd = window.setTimeout(() => root.classList.remove("header-snapping"), SNAP_MS)
    }

    const update = () => {
      frame = 0
      const y = clampY()
      const delta = y - lastY
      lastY = y
      if (delta === 0) return
      root.classList.remove("header-snapping")
      lastDir = delta > 0 ? 1 : -1
      shift = Math.min(HEADER_H, Math.max(0, shift + delta))
      // Near the top the header sits exactly where the page puts it.
      if (y < HEADER_H) shift = Math.min(shift, y)
      set(shift)
      clearTimeout(idle)
      idle = window.setTimeout(snap, 140)
    }

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      ro?.disconnect()
      if (frame) cancelAnimationFrame(frame)
      clearTimeout(idle)
      clearTimeout(snapEnd)
      root.classList.remove("header-snapping")
      set(0)
    }
  }, [pinned])
}
