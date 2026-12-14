import { useEffect, useState } from "react"

export type ThemeChoice = "light" | "dark" | "system"
const KEY = "santora-theme"

/**
 * Runs inline in <head> before the page paints, so the right theme shows from the first frame.
 * Keep it tiny and dependency-free; it is stringified into the document.
 */
export const themeBootScript = `(function(){try{var c=localStorage.getItem("${KEY}")||"system";var d=c==="dark"||(c!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";}catch(e){}})()`

function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY)
    return v === "light" || v === "dark" ? v : "system"
  } catch {
    return "system"
  }
}

function apply(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches)
  const root = document.documentElement
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? "dark" : "light"
  syncThemeColor()
}

/** Browser chrome color: the Preview strip's amber while it shows, otherwise the page background. */
export function syncThemeColor() {
  const root = document.documentElement
  const dark = root.classList.contains("dark")
  const preview = !!document.querySelector(".preview-strip")
  const color = preview ? (dark ? "#461901" : "#fef3c6") : dark ? "#0a0a0a" : "#ffffff"
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color)
}

/** Light / dark / system, saved on this device. System follows the OS setting live. */
export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>("system")

  useEffect(() => {
    setChoice(readChoice())
  }, [])

  useEffect(() => {
    apply(choice)
    if (choice !== "system") return
    const mq = matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => apply("system")
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [choice])

  function set(next: ThemeChoice) {
    try {
      if (next === "system") localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, next)
    } catch {
      // private mode: still switch for this visit
    }
    setChoice(next)
  }

  return [choice, set] as const
}
