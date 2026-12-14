// Thin, styled wrappers over ui-sdk's unstyled components. Pages use these so the
// look stays consistent and can be rebranded in one place.

import { Button as UIButton } from "@ui-sdk/react/button"
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox"
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog"
import {
  Drawer,
  DrawerBackdrop,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
} from "@ui-sdk/react/drawer"
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field"
import { Input } from "@ui-sdk/react/input"
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select"
import { Switch, SwitchThumb } from "@ui-sdk/react/switch"
import { Textarea } from "@ui-sdk/react/textarea"
import { Toast, ToastClose, ToastDescription, ToastRegion, ToastTitle } from "@ui-sdk/react/toast"
import type { ComponentProps, ReactNode } from "react"

export { toast } from "@ui-sdk/react/toast"

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ")
}

// ---------- Buttons ----------

const VARIANTS = {
  primary: "border-0 bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-800",
  secondary: "border border-gray-300 bg-white text-gray-900 hover:bg-gray-50",
  ghost: "border-0 bg-transparent shadow-none text-gray-700 hover:bg-gray-100",
  danger: "border-0 bg-red-600 text-white hover:bg-red-700",
  link: "border-0 bg-transparent shadow-none text-brand-700 underline-offset-2 hover:underline px-0! h-auto!",
}
const SIZES = { sm: "h-9 px-3 text-sm", md: "h-11 px-4 text-base", lg: "h-12 px-5 text-base" }

export function buttonClass(variant: keyof typeof VARIANTS = "primary", size: keyof typeof SIZES = "md", extra?: string) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors select-none",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
    "disabled:opacity-50 data-disabled:opacity-50 data-pending:opacity-70",
    VARIANTS[variant],
    SIZES[size],
    extra,
  )
}

type BtnProps = ComponentProps<typeof UIButton> & {
  variant?: keyof typeof VARIANTS
  size?: keyof typeof SIZES
  className?: string
}

export function Btn({ variant = "primary", size = "md", className, ...props }: BtnProps) {
  return <UIButton {...props} className={buttonClass(variant, size, className)} />
}

// ---------- Fields ----------

type TextFieldProps = {
  label: ReactNode
  name: string
  description?: ReactNode
  error?: string | null
  className?: string
  inputClassName?: string
} & Omit<ComponentProps<typeof Input>, "name" | "className">

export function TextField({ label, name, description, error, className, inputClassName, ...input }: TextFieldProps) {
  return (
    <Field name={name} invalid={error ? true : undefined} className={cx("flex flex-col gap-1.5", className)}>
      <FieldLabel className="label">{label}</FieldLabel>
      <Input {...input} className={cx("input", inputClassName)} />
      {description ? <FieldDescription className="text-xs text-gray-500">{description}</FieldDescription> : null}
      <FieldError match={error ? true : undefined} className="text-sm text-red-600">
        {error ?? undefined}
      </FieldError>
    </Field>
  )
}

export function TextAreaField({
  label,
  name,
  description,
  className,
  ...props
}: { label: ReactNode; name: string; description?: ReactNode; className?: string } & Omit<
  ComponentProps<typeof Textarea>,
  "name" | "className"
>) {
  return (
    <Field name={name} className={cx("flex flex-col gap-1.5", className)}>
      <FieldLabel className="label">{label}</FieldLabel>
      <Textarea {...props} className="input h-auto! min-h-20 py-2" />
      {description ? <FieldDescription className="text-xs text-gray-500">{description}</FieldDescription> : null}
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
      <Checkbox
        {...props}
        className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border border-gray-400 bg-white data-checked:border-brand-700 data-checked:bg-brand-700"
      >
        <CheckboxIndicator aria-hidden="true" className="text-xs leading-none font-bold text-white">
          ✓
        </CheckboxIndicator>
      </Checkbox>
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
        {description ? <span className="block text-xs text-gray-500">{description}</span> : null}
      </span>
      <Switch
        {...props}
        className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full bg-gray-300 p-0.5 transition-colors data-checked:bg-brand-700"
      >
        <SwitchThumb className="block size-6 rounded-full bg-white shadow transition-transform data-checked:translate-x-5" />
      </Switch>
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
  return (
    <Field name={name} className={cx("flex flex-col gap-1.5", className)}>
      {label ? <FieldLabel className="label">{label}</FieldLabel> : null}
      <Select<T>
        name={name}
        value={value}
        defaultValue={defaultValue}
        placeholder={placeholder}
        presentation="auto"
        onValueChange={(v) => {
          if (v !== null && v !== undefined && onValueChange) onValueChange(v as T)
        }}
      >
        <SelectTrigger className="input flex items-center justify-between text-left">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="z-50 max-h-80 overflow-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
          {options.map((o) => (
            <SelectItem
              key={o.value}
              value={o.value}
              className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-base data-highlighted:bg-gray-100"
            >
              {o.label}
              <SelectItemIndicator className="text-brand-700">✓</SelectItemIndicator>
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
  return (
    <Field className="flex flex-col gap-1.5">
      <FieldLabel className="label">{label}</FieldLabel>
      <Select<string>
        multiple
        value={value}
        placeholder={placeholder}
        presentation="auto"
        onValueChange={(v) => onValueChange((v as string[] | null) ?? [])}
      >
        <SelectTrigger className="input flex items-center justify-between truncate text-left">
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
        <SelectContent className="z-50 max-h-80 overflow-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
          {options.map((o) => (
            <SelectItem
              key={o.value}
              value={o.value}
              className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-base data-highlighted:bg-gray-100"
            >
              {o.label}
              <SelectItemIndicator className="text-brand-700">✓</SelectItemIndicator>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {description ? <FieldDescription className="text-xs text-gray-500">{description}</FieldDescription> : null}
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
}: {
  value: number
  onChange: (n: number) => void
  label: string
  max?: number
  disabled?: boolean
}) {
  return (
    <NumberInput
      value={value}
      min={0}
      max={max}
      disabled={disabled}
      onValueChange={(v) => onChange(v ?? 0)}
      onValueCommit={(v) => onChange(v ?? 0)}
    >
      <NumberInputGroup className="data-disabled:opacity-50">
        <NumberInputDecrement
          aria-label={`Fewer ${label}`}
          className="h-11! w-11!"
        />
        <NumberInputControl
          aria-label={`Quantity of ${label}`}
          inputMode="numeric"
          className="h-11! w-12! text-base! tabular-nums"
        />
        <NumberInputIncrement
          aria-label={`More ${label}`}
          className="h-11! w-11!"
        />
      </NumberInputGroup>
    </NumberInput>
  )
}

// ---------- Segmented control ----------

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: Option<T>[]
  value: T
  onChange: (v: T) => void
  label: string
  className?: string
}) {
  return (
    <SegmentedControl
      aria-label={label}
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      className={cx("relative inline-flex rounded-lg bg-gray-100 p-1", className)}
    >
      <SegmentedControlIndicator className="rounded-md bg-white shadow-sm" />
      {options.map((o) => (
        <SegmentedControlItem
          key={o.value}
          value={o.value}
          className="relative z-10 flex-1 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-gray-600 data-checked:text-gray-900"
        >
          {o.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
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
    <Drawer open={open} onOpenChange={(o) => onOpenChange(o)} side="bottom">
      <DrawerBackdrop />
      <DrawerContent className="mx-auto flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl bg-white">
        <DrawerHandle className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-gray-300" />
        <div className="flex items-start justify-between gap-4 px-4 pt-3 pb-2">
          <div>
            <DrawerTitle className="text-lg font-semibold">{title}</DrawerTitle>
            {description ? <DrawerDescription className="text-sm text-gray-500">{description}</DrawerDescription> : null}
          </div>
          <button
            type="button"
            className="-mr-2 flex size-10 items-center justify-center rounded-full text-2xl text-gray-500 hover:bg-gray-100"
            aria-label="Close"
            onClick={() => onOpenChange(false)}
          >
            ×
          </button>
        </div>
        <div className="pb-safe min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">{children}</div>
      </DrawerContent>
    </Drawer>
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
    <Dialog open={open} onOpenChange={(o) => onOpenChange?.(o)} dismissible={dismissible}>
      <DialogBackdrop />
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <DialogTitle className="text-xl font-semibold">{title}</DialogTitle>
        {description ? <DialogDescription className="mt-2 text-sm text-gray-600">{description}</DialogDescription> : null}
        <div className="mt-4">{children}</div>
        {dismissible ? <DialogClose className="sr-only">Close</DialogClose> : null}
      </DialogContent>
    </Dialog>
  )
}

export function Toasts() {
  return (
    <ToastRegion className="fixed inset-x-0 bottom-4 z-[100] mx-auto flex w-full max-w-sm flex-col items-center gap-2 px-4">
      {() => (
        <Toast className="flex w-full items-start gap-3 rounded-xl bg-gray-900 px-4 py-3 text-white shadow-lg data-[type=error]:bg-red-700 data-[type=success]:bg-emerald-700">
          <div className="flex-1">
            <ToastTitle className="text-sm font-medium" />
            <ToastDescription className="text-xs opacity-90" />
          </div>
          <ToastClose aria-label="Dismiss" className="opacity-70" />
        </Toast>
      )}
    </ToastRegion>
  )
}

// ---------- Small display pieces ----------

const STATUS_STYLE: Record<string, string> = {
  awaiting_payment: "bg-amber-100 text-amber-800",
  paid: "bg-blue-100 text-blue-800",
  shipped: "bg-indigo-100 text-indigo-800",
  delivered: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-gray-200 text-gray-700",
  refunded: "bg-gray-200 text-gray-700",
  active: "bg-emerald-100 text-emerald-800",
  invited: "bg-blue-100 text-blue-800",
  pending: "bg-amber-100 text-amber-800",
  disabled: "bg-gray-200 text-gray-700",
}

export const STATUS_LABEL: Record<string, string> = {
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
  return (
    <span className={cx("inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_STYLE[status] ?? "bg-gray-100")}>
      {STATUS_LABEL[status] ?? status}
    </span>
  )
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-sm text-gray-600">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}

export function Alert({ tone = "error", children }: { tone?: "error" | "info" | "success" | "warning"; children: ReactNode }) {
  const styles = {
    error: "border-red-200 bg-red-50 text-red-800",
    info: "border-blue-200 bg-blue-50 text-blue-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
  }
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-lg border px-3 py-2 text-sm", styles[tone])}>
      {children}
    </div>
  )
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium tracking-wide text-gray-500 uppercase">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-gray-500">{hint}</div> : null}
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
