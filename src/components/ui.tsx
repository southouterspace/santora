// App-level wrappers over the shadcn components in ./ui/ (ui-sdk base, Luma preset).
// Pages use these so the look stays consistent and can be restyled in one place.

import { MinusIcon, PlusIcon } from "lucide-react"
import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react"
import { Alert as AlertBox, AlertDescription } from "~/components/ui/alert"
import { Badge } from "~/components/ui/badge"
import { Button, buttonVariants } from "~/components/ui/button"
import { Checkbox } from "~/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "~/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "~/components/ui/field"
import { Input } from "~/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select"
import { Sheet as SheetRoot, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "~/components/ui/sheet"
import { Switch } from "~/components/ui/switch"
import { Textarea } from "~/components/ui/textarea"
import { Toaster } from "~/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group"
import { useStatusLabel } from "~/lib/use-copy"

export { toast } from "~/components/ui/toast"

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ")
}

// ---------- Buttons ----------

const VARIANTS = {
  primary: "default",
  secondary: "outline",
  ghost: "ghost",
  danger: "destructive",
  link: "link",
  // Brand accent (volt) versions
  accent: "accent",
  "accent-outline": "accent-outline",
  "accent-secondary": "accent-secondary",
  "accent-ghost": "accent-ghost",
  "accent-link": "accent-link",
} as const
// Phones get 44px touch targets; desktop steps down to the preset's sizes.
const SIZES = {
  sm: { size: "sm", extra: "h-9 sm:h-8" },
  md: { size: "lg", extra: "h-11 px-4 text-base sm:h-10 sm:text-sm" },
  lg: { size: "lg", extra: "h-12 px-5 text-base sm:h-11" },
} as const

function buttonExtra(variant: keyof typeof VARIANTS, size: keyof typeof SIZES, extra?: string) {
  return cx(variant === "link" || variant === "accent-link" ? "h-auto! px-0!" : SIZES[size].extra, "data-pending:opacity-70", extra)
}

/** Button classes for links and other elements that should look like a button. */
export function buttonClass(variant: keyof typeof VARIANTS = "primary", size: keyof typeof SIZES = "md", extra?: string) {
  return buttonVariants({ variant: VARIANTS[variant], size: SIZES[size].size, className: buttonExtra(variant, size, extra) })
}

type BtnProps = Omit<ComponentProps<typeof Button>, "variant" | "size"> & {
  variant?: keyof typeof VARIANTS
  size?: keyof typeof SIZES
  className?: string
}

export function Btn({ variant = "primary", size = "md", className, ...props }: BtnProps) {
  return <Button {...props} variant={VARIANTS[variant]} size={SIZES[size].size} className={buttonExtra(variant, size, className)} />
}

// ---------- Fields ----------

const INPUT = "h-11 text-base sm:h-10"

type TextFieldProps = {
  label: ReactNode
  name: string
  description?: ReactNode
  error?: string | null
  className?: string
  inputClassName?: string
  /** Shown inside the field at the end (an icon or small button), using shadcn's InputGroup. */
  end?: ReactNode
} & Omit<ComponentProps<typeof Input>, "name" | "className">

export function TextField({ label, name, description, error, className, inputClassName, id, end, ...input }: TextFieldProps) {
  const auto = useId()
  const inputId = id ?? auto
  return (
    <Field data-invalid={error ? true : undefined} className={cx("gap-2", className)}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      {end ? (
        <InputGroup className={INPUT} data-disabled={input.disabled ? true : undefined}>
          <InputGroupInput
            {...input}
            id={inputId}
            name={name}
            aria-invalid={error ? true : undefined}
            aria-describedby={description ? `${inputId}-desc` : undefined}
            className={cx("text-base", inputClassName)}
          />
          <InputGroupAddon align="inline-end">{end}</InputGroupAddon>
        </InputGroup>
      ) : (
        <Input
          {...input}
          id={inputId}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={description ? `${inputId}-desc` : undefined}
          className={cx(INPUT, inputClassName)}
        />
      )}
      {description ? <FieldDescription id={`${inputId}-desc`}>{description}</FieldDescription> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  )
}

export function TextAreaField({
  label,
  name,
  description,
  className,
  id,
  onValueChange,
  ...props
}: { label: ReactNode; name: string; description?: ReactNode; className?: string; onValueChange?: (v: string) => void } & Omit<
  ComponentProps<typeof Textarea>,
  "name" | "className"
>) {
  const auto = useId()
  const inputId = id ?? auto
  return (
    <Field className={cx("gap-2", className)}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <Textarea
        {...props}
        id={inputId}
        name={name}
        onChange={(e) => {
          props.onChange?.(e)
          onValueChange?.(e.currentTarget.value)
        }}
        className="min-h-20 text-base sm:text-sm"
      />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  )
}

export function CheckField({
  children,
  className,
  ...props
}: ComponentProps<typeof Checkbox> & { children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex cursor-pointer items-start gap-3 text-sm", className)}>
      <Checkbox {...props} className="mt-0.5 size-5" />
      <span className="leading-snug">{children}</span>
    </label>
  )
}

export function SwitchField({
  label,
  description,
  ...props
}: ComponentProps<typeof Switch> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-2">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description ? <span className="block text-xs text-muted-foreground">{description}</span> : null}
      </span>
      <Switch {...props} className="mt-0.5" />
    </label>
  )
}

export interface Option<T extends string = string> {
  value: T
  label: string
}

export function SelectField<T extends string>({
  label,
  name,
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  className,
}: {
  label?: ReactNode
  name?: string
  options: Option<T>[]
  value?: T | null
  defaultValue?: T | null
  onValueChange?: (v: T) => void
  placeholder?: string
  className?: string
}) {
  const id = useId()
  return (
    <Field className={cx("gap-2", className)}>
      {label ? <FieldLabel htmlFor={id}>{label}</FieldLabel> : null}
      <Select<T>
        // Anchored to the field on phones too, not a bottom sheet.
        presentation="popover"
        name={name}
        value={value}
        defaultValue={defaultValue}
        placeholder={placeholder}
        onValueChange={(v) => {
          if (v !== null && v !== undefined && onValueChange) onValueChange(v as T)
        }}
      >
        <SelectTrigger id={id} className={cx("w-full", INPUT)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} className="min-h-11 text-base sm:min-h-9 sm:text-sm">
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

export function MultiSelectField({
  label,
  options,
  value,
  onValueChange,
  placeholder,
  description,
}: {
  label: ReactNode
  options: Option[]
  value: string[]
  onValueChange: (v: string[]) => void
  placeholder: string
  description?: ReactNode
}) {
  const id = useId()
  return (
    <Field className="gap-2">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select<string>
        // Anchored to the field on phones too, not a bottom sheet.
        presentation="popover"
        multiple
        value={value}
        placeholder={placeholder}
        onValueChange={(v) => onValueChange((v as string[] | null) ?? [])}
      >
        <SelectTrigger id={id} className={cx("w-full truncate", INPUT)}>
          <SelectValue>
            {() =>
              value.length === 0
                ? placeholder
                : value.length <= 2
                  ? value.map((v) => options.find((o) => o.value === v)?.label ?? v).join(", ")
                  : `${value.length} selected`
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} className="min-h-11 text-base sm:min-h-9 sm:text-sm">
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  )
}

// ---------- Quantity stepper ----------

export function QtyInput({
  value,
  onChange,
  label,
  max = 999,
  disabled,
  compact,
}: {
  value: number
  onChange: (n: number) => void
  label: string
  max?: number
  disabled?: boolean
  /** Smaller on desktop, for product cards and the order panel. Phones keep the full touch size. */
  compact?: boolean
}) {
  // What's typed so far. Clearing the field to type a new number must not count as "remove this item".
  const [draft, setDraft] = useState<string | null>(null)
  const buttonSize = cx("size-11 sm:size-10", compact && "lg:size-8")
  const clamp = (n: number) => Math.max(0, Math.min(max, Number.isFinite(n) ? Math.floor(n) : 0))
  return (
    <div role="group" aria-label={`Quantity of ${label}`} className={cx("inline-flex items-center gap-1", disabled && "opacity-50")}>
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        className={buttonSize}
        aria-label={`Fewer ${label}`}
        disabled={disabled || value <= 0}
        onClick={() => onChange(clamp(value - 1))}
      >
        <MinusIcon />
      </Button>
      <Input
        aria-label={`Quantity of ${label}`}
        inputMode="numeric"
        pattern="[0-9]*"
        disabled={disabled}
        value={draft ?? String(value)}
        onChange={(e) => {
          const digits = e.currentTarget.value.replace(/\D/g, "")
          setDraft(digits === "" ? "" : null)
          if (digits !== "") onChange(clamp(Number(digits)))
        }}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => {
          if (draft === "") onChange(0)
          setDraft(null)
        }}
        className={cx("h-11 w-14 text-center text-base tabular-nums sm:h-10", compact && "lg:h-8 lg:w-11 lg:px-1")}
      />
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        className={buttonSize}
        aria-label={`More ${label}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + 1))}
      >
        <PlusIcon />
      </Button>
    </div>
  )
}

// ---------- Radio groups ----------

const RADIO_STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/**
 * Keyboard handling for a custom role="radiogroup" (WAI-ARIA radio pattern): the group is one Tab
 * stop (give the checked radio tabIndex 0 and the rest -1), and arrow keys, Home and End move the
 * choice. Put it on the group's onKeyDown.
 */
export function onRadioGroupKeyDown(e: KeyboardEvent<HTMLElement>) {
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')]
  const i = radios.indexOf(document.activeElement as HTMLElement)
  if (i < 0 || radios.length < 2) return
  const next = e.key === "Home" ? 0 : e.key === "End" ? radios.length - 1 : e.key in RADIO_STEP ? (i + RADIO_STEP[e.key] + radios.length) % radios.length : -1
  if (next < 0) return
  e.preventDefault()
  radios[next].focus()
  radios[next].click()
}

// ---------- Segmented control ----------

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: Array<{ value: T; label: ReactNode; /** Accessible name when the label is a logo. */ text?: string }>
  value: T
  onChange: (v: T) => void
  label: string
  className?: string
}) {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(v: unknown) => {
        const next = Array.isArray(v) ? v[0] : v
        if (next) onChange(next as T)
      }}
      spacing={0}
      variant="outline"
      className={cx("w-full sm:w-fit", className)}
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          aria-label={o.text}
          className="h-10 flex-1 px-3 data-pressed:bg-primary data-pressed:text-primary-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:h-9"
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

// ---------- Overlays ----------

/** A bottom sheet on phones that also works on desktop. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
}) {
  return (
    <SheetRoot open={open} onOpenChange={(o: boolean) => onOpenChange(o)}>
      <SheetContent side="bottom" className="sheet-surface mx-auto max-h-[92dvh] w-full max-w-2xl">
        <SheetHeader className="pr-14">
          <SheetTitle className="text-lg">{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <div className="pb-safe min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">{children}</div>
      </SheetContent>
    </SheetRoot>
  )
}

/**
 * A bar docked to the bottom of the screen that looks like the bottom Sheet (same surface styles
 * via .sheet-surface) but is a plain element: no dialog, focus trap or scroll lock, so the page
 * scrolls and works normally. It slides up when `open` turns true and back down when it turns false.
 */
export function DockedSheet({ open, label, children }: { open: boolean; label: string; children: ReactNode }) {
  // Keep the safe-area color matched until the slide-down finishes.
  const [canvas, setCanvas] = useState(open)
  useEffect(() => {
    if (open) return setCanvas(true)
    const t = setTimeout(() => setCanvas(false), 220)
    return () => clearTimeout(t)
  }, [open])
  useBottomBarCanvas(canvas)
  return (
    <section
      aria-label={label}
      aria-hidden={!open}
      inert={!open}
      className={cx(
        "docked-sheet sheet-surface pb-safe fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-2xl px-4 pt-[15px] text-base",
        "transition-[translate,opacity] duration-200 ease-in-out motion-reduce:transition-none",
        open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[calc(100%+3rem)] opacity-0",
      )}
    >
      {children}
    </section>
  )
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  dismissible = true,
}: {
  open: boolean
  onOpenChange?: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  dismissible?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={(o: boolean) => onOpenChange?.(o)} dismissible={dismissible}>
      <DialogContent showCloseButton={dismissible} className="w-[calc(100%-2rem)] max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl">{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div>{children}</div>
      </DialogContent>
    </Dialog>
  )
}

export function Toasts() {
  return <Toaster />
}

// ---------- Multi-select ----------

/** "Select all shown" row. Shows a dash when some are picked; tapping it then clears the selection. */
export function SelectAllRow({
  shownIds,
  selected,
  onChange,
  className,
}: {
  shownIds: number[]
  selected: Set<number>
  onChange: (next: Set<number>) => void
  className?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  const all = shownIds.length > 0 && shownIds.every((id) => selected.has(id))
  const some = selected.size > 0 && !all
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = some
  }, [some])
  return (
    <div className={cx("flex items-center justify-between gap-3 px-3 py-2 text-xs text-muted-foreground", className)}>
      <label className="flex items-center gap-3">
        <input
          ref={ref}
          type="checkbox"
          className="size-4 accent-primary"
          checked={all}
          onChange={() => onChange(selected.size > 0 ? new Set() : new Set(shownIds))}
        />
        {selected.size > 0 ? `${selected.size} selected` : "Select all shown"}
      </label>
      {selected.size > 0 ? (
        <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => onChange(new Set())}>
          Clear
        </button>
      ) : null}
    </div>
  )
}

let bottomBars = 0
/** While `on`, the page canvas takes the bar color so the zone under a bottom bar matches it. */
function useBottomBarCanvas(on: boolean) {
  useEffect(() => {
    if (!on) return
    bottomBars++
    document.documentElement.classList.add("has-bottom-bar")
    return () => {
      bottomBars--
      if (bottomBars === 0) document.documentElement.classList.remove("has-bottom-bar")
    }
  }, [on])
}
/**
 * Bar pinned to the bottom of the screen. While one is showing, the page's canvas takes the bar's
 * color, so the area under it (the home-indicator zone and Safari's toolbar on iOS) matches the bar
 * instead of showing the darker page background.
 */
export function BottomBar({ className, children }: { className?: string; children: ReactNode }) {
  useBottomBarCanvas(true)
  return (
    <div className={cx("pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card px-4 pt-3", className)}>{children}</div>
  )
}

/** Bar pinned to the bottom of the screen while items are selected: count, Clear, and the main action. */
export function SelectionBar({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  if (count === 0) return null
  return (
    <BottomBar>
      <div className="mx-auto flex max-w-6xl items-center gap-2">
        <span className="mr-auto text-sm font-medium tabular-nums">{count} selected</span>
        <Btn variant="secondary" size="sm" onClick={onClear}>
          Clear
        </Btn>
        {children}
      </div>
    </BottomBar>
  )
}

// ---------- Small display pieces ----------

const STATUS_STYLE: Record<string, string> = {
  draft: "border border-dashed border-border bg-transparent text-muted-foreground",
  awaiting_payment: "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300",
  paid: "bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300",
  shipped: "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300",
  delivered: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300",
  cancelled: "bg-muted text-muted-foreground",
  refunded: "bg-muted text-muted-foreground",
  active: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300",
  invited: "bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300",
  pending: "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300",
  disabled: "bg-muted text-muted-foreground",
}

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  awaiting_payment: "Awaiting payment",
  paid: "Paid",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
  active: "Active",
  invited: "Invited",
  pending: "Needs approval",
  disabled: "Disabled",
}

export function StatusBadge({ status }: { status: string }) {
  const label = useStatusLabel(STATUS_LABEL)
  return (
    <Badge variant="secondary" className={STATUS_STYLE[status]}>
      {label(status)}
    </Badge>
  )
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={cx("mb-4 flex flex-wrap justify-between gap-3", description ? "items-end" : "items-center")}>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}

export function Alert({ tone = "error", children }: { tone?: "error" | "info" | "success" | "warning"; children: ReactNode }) {
  const styles = {
    error: "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-destructive",
    info: "border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-300",
    success: "border-brand-ink/30 bg-brand-soft text-brand-ink",
    warning: "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300",
  }
  return (
    <AlertBox role={tone === "error" ? "alert" : "status"} className={styles[tone]}>
      <AlertDescription className="text-current">{children}</AlertDescription>
    </AlertBox>
  )
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  )
}

/** Read a native form into a plain object of strings. */
export function formValues(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {}
  new FormData(form).forEach((v, k) => {
    out[k] = typeof v === "string" ? v : ""
  })
  return out
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message)
      if (Array.isArray(parsed) && parsed[0]?.message) return parsed[0].message
    } catch {
      // not a validation error
    }
    return err.message
  }
  return "Something went wrong. Please try again."
}
