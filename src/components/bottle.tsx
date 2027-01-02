import { cx } from "~/components/ui"
import type { BottleKind } from "~/lib/variants"

/**
 * Product picture: one shared pixel-shader bottle per shape (see .bottle in styles.css) with the
 * strength set as text on top, so every strength has its own image at no extra download.
 * Decorative: the card already says the same thing in text.
 */
export function Bottle({ kind, strength, className }: { kind: BottleKind; strength: string; className?: string }) {
  return (
    <div aria-hidden="true" className={cx("bottle", `bottle-${kind}`, className)}>
      {kind === "pen" ? null : (
        <div className="bottle-label">
          {strength ? <span className="bottle-strength">{strength}</span> : null}
        </div>
      )}
    </div>
  )
}
