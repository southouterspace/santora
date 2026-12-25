import { createFileRoute, useRouter } from "@tanstack/react-router"
import { Input } from "~/components/ui/input"
import { useEffect, useMemo, useState } from "react"
import {
  Alert,
  Btn,
  PageHeader,
  Segmented,
  Sheet,
  SwitchField,
  TextAreaField,
  TextField,
  cx,
  errorMessage,
  formValues,
  toast,
  SelectAllRow,
  SelectionBar,
} from "~/components/ui"
import { centsToInput, formatMoney, formatPercent, parseMoney } from "~/lib/money"
import { groupVariants } from "~/lib/variants"
import { adminGetSettings, adminListProducts, bulkAdjustPrices, bulkSetPrices, deleteProduct, saveProduct } from "~/server/fns/admin"

export const Route = createFileRoute("/admin/products")({
  loader: async () => {
    const [products, settings] = await Promise.all([adminListProducts(), adminGetSettings()])
    return { products, trackInventory: settings.inventory.track }
  },
  component: ProductsPage,
})

type Product = Awaited<ReturnType<typeof adminListProducts>>[number]
/** Starting values for a new option of an existing product. */
type Template = {
  name: string
  category: string
  description: string | null
  optionLabel: string
}
type Editing = Product | "new" | { template: Template } | null

function ProductsPage() {
  const { products, trackInventory } = Route.useLoaderData()
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState<Editing>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [bulkOpen, setBulkOpen] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return products.filter((p) => !q || `${p.name} ${p.strength} ${p.category} ${p.sku ?? ""}`.toLowerCase().includes(q))
  }, [products, query])

  const groups = useMemo(() => groupVariants(filtered), [filtered])
  const categories = useMemo(() => [...new Set(products.map((p) => p.category))].sort(), [products])
  const missingCost = products.filter((p) => p.active && p.costCents === null).length

  // Wide screens show the list as a table; the header and every row share these columns.
  const columns = trackInventory
    ? "lg:grid lg:grid-cols-[minmax(0,1.6fr)_5.5rem_minmax(0,1fr)_4.5rem_4rem_5.5rem_5.5rem_4rem] lg:gap-4"
    : "lg:grid lg:grid-cols-[minmax(0,1.6fr)_5.5rem_minmax(0,1fr)_4.5rem_5.5rem_5.5rem_4rem] lg:gap-4"

  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <div>
      <PageHeader
        title="Products"
        description={`${products.filter((p) => p.active).length} active of ${products.length}`}
        actions={
          <>
            <Btn size="sm" onClick={() => setEditing("new")}>
              Add product
            </Btn>
          </>
        }
      />
      {missingCost > 0 ? (
        <div className="mb-3">
          <Alert tone="warning">
            {missingCost} active product{missingCost === 1 ? " has" : "s have"} no cost, so profit can't be counted for them.
          </Alert>
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        <Input
          type="search"
          aria-label="Search products"
          placeholder="Search products"
          value={query}
          onValueChange={setQuery}
          className="h-11 text-base sm:h-10"
        />

        <div className="card divide-y divide-border/60">
          <SelectAllRow shownIds={filtered.map((p) => p.id)} selected={selected} onChange={setSelected} />
          <div aria-hidden="true" className="hidden items-center gap-3 px-3 py-2 text-xs font-medium text-muted-foreground lg:flex">
            <span className="w-4 shrink-0" />
            <div className={cx("flex-1", columns)}>
              <span>Product</span>
              <span>Option</span>
              <span>Category</span>
              <span>Visibility</span>
              {trackInventory ? <span className="text-right">Stock</span> : null}
              <span className="text-right">Price</span>
              <span className="text-right">Cost</span>
              <span className="text-right">Margin</span>
            </div>
            <span className="w-24" />
          </div>
          {groups.map((g) => {
            const addOption = (
              <Btn
                variant="secondary"
                size="sm"
                onClick={() =>
                  setEditing({
                    template: {
                      name: g.name,
                      category: g.category,
                      description: g.description,
                      optionLabel: g.optionLabel,
                    },
                  })
                }
              >
                Add option
              </Btn>
            )
            return (
              <div key={g.key}>
                <div className="flex items-center justify-between gap-3 bg-muted/50 px-3 py-2 lg:hidden">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{g.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {g.category} · {g.variants.length} {g.variants.length === 1 ? "option" : "options"} · {g.optionLabel}
                    </div>
                  </div>
                  {addOption}
                </div>
                {g.variants.map((p, i) => {
                  const margin =
                    p.costCents !== null && p.listPriceCents > 0 ? ((p.listPriceCents - p.costCents) / p.listPriceCents) * 100 : null
                  const noCost = "text-amber-700 dark:text-amber-300"
                  return (
                    <div
                      key={p.id}
                      className={cx(
                        "flex items-center gap-3 border-t border-border py-2.5 pr-3 pl-6 lg:py-0 lg:pl-3 lg:hover:bg-muted/50",
                        // On wide screens the product name sits in its first row, so only that row starts with a full line.
                        i === 0 ? "lg:border-t-0" : "lg:border-border/40",
                      )}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${p.name} ${p.strength}`}
                        className="size-4 shrink-0 accent-primary"
                        checked={selected.has(p.id)}
                        onChange={() => toggle(p.id)}
                      />
                      <button
                        type="button"
                        className={cx(
                          "flex min-w-0 flex-1 items-center justify-between gap-3 text-left lg:py-2.5 lg:text-sm",
                          columns,
                          !p.active && "opacity-60",
                        )}
                        onClick={() => setEditing(p)}
                      >
                        <span className={cx("hidden truncate font-semibold lg:block", i > 0 && "lg:opacity-0")}>{p.name}</span>
                        <span className="min-w-0 lg:contents">
                          <span className="block truncate font-medium lg:font-normal">{p.strength || "Default"}</span>
                          <span className={cx("hidden truncate text-muted-foreground lg:block", i > 0 && "lg:opacity-0")}>
                            {p.category}
                          </span>
                          <span className="block text-xs text-muted-foreground lg:contents lg:text-sm">
                            <span>{p.active ? "Shown" : "Hidden"}</span>
                            {trackInventory ? (
                              <span className="lg:text-right lg:tabular-nums">
                                <span className="lg:hidden"> · Stock </span>
                                {p.stock ?? "∞"}
                              </span>
                            ) : null}
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-sm tabular-nums lg:contents">
                          <span className="block font-semibold lg:text-right">{formatMoney(p.listPriceCents)}</span>
                          <span className="block text-xs text-muted-foreground lg:contents lg:text-sm">
                            <span className={cx("lg:text-right", p.costCents === null && noCost)}>
                              {p.costCents === null ? (
                                "No cost"
                              ) : (
                                <>
                                  <span className="lg:hidden">Cost </span>
                                  {formatMoney(p.costCents)}
                                </>
                              )}
                            </span>
                            <span className="lg:text-right">
                              {margin === null ? null : (
                                <>
                                  <span className="lg:hidden"> · </span>
                                  {formatPercent(margin, 0)}
                                </>
                              )}
                            </span>
                          </span>
                        </span>
                      </button>
                      <div className="hidden w-24 justify-end lg:flex">{i === 0 ? addOption : null}</div>
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>

      <ProductSheet
        product={editing}
        categories={categories}
        trackInventory={trackInventory}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          router.invalidate()
        }}
      />
      <BulkSheet
        open={bulkOpen}
        ids={[...selected]}
        products={products.filter((p) => selected.has(p.id))}
        onClose={() => setBulkOpen(false)}
        onDone={() => {
          setBulkOpen(false)
          setSelected(new Set())
          router.invalidate()
        }}
      />
      <SelectionBar count={selected.size} onClear={() => setSelected(new Set())}>
        <Btn size="sm" onClick={() => setBulkOpen(true)}>
          Change prices
        </Btn>
      </SelectionBar>
      {selected.size > 0 ? <div className="h-20" aria-hidden="true" /> : null}
    </div>
  )
}

function ProductSheet({
  product,
  categories,
  trackInventory,
  onClose,
  onSaved,
}: {
  product: Editing
  categories: string[]
  trackInventory: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const p = product && product !== "new" && !("template" in product) ? product : null
  const t: Partial<Template> = product && product !== "new" && "template" in product ? product.template : {}
  const [active, setActive] = useState(true)
  const key = product === "new" ? "new" : p ? p.id : t.name ? `t-${t.name}` : "none"
  useEffect(() => {
    setActive(p?.active ?? true)
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <Sheet
      open={product !== null}
      onOpenChange={(o) => !o && onClose()}
      title={p ? `Edit ${p.name} ${p.strength}`.trim() : t.name ? `Add an option to ${t.name}` : "Add product"}
    >
      <form
        key={key}
        className="flex flex-col gap-4 pb-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setError(null)
          const v = formValues(e.currentTarget)
          const list = parseMoney(v.listPrice)
          if (list === null) return setError("Enter a list price.")
          try {
            await saveProduct({
              data: {
                id: p?.id,
                name: v.name,
                strength: v.strength,
                category: v.category || "Other",
                description: v.description || null,
                sku: v.sku || null,
                listPriceCents: list,
                costCents: parseMoney(v.cost),
                stock: v.stock === "" || v.stock === undefined ? null : Number(v.stock),
                active,
                sortOrder: Number(v.sortOrder || 0),
                optionLabel: v.optionLabel?.trim() || null,
              },
            })
            toast.success("Product saved")
            onSaved()
          } catch (err) {
            setError(errorMessage(err))
          }
        }}
      >
        {error ? <Alert>{error}</Alert> : null}
        <TextField
          label="Name"
          name="name"
          defaultValue={p?.name ?? t.name}
          required
          description="Products with the same name show as one product with options."
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Option" name="strength" defaultValue={p?.strength} placeholder="10mg" />
          <TextField
            label="Option label"
            name="optionLabel"
            defaultValue={p?.optionLabel ?? t.optionLabel ?? ""}
            placeholder="Strength"
            description="Applies to every option"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Category" name="category" defaultValue={p?.category ?? t.category} list="product-categories" />
          <datalist id="product-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TextField label="List price ($)" name="listPrice" inputMode="decimal" defaultValue={centsToInput(p?.listPriceCents)} required />
          <TextField
            label="Your cost ($)"
            name="cost"
            inputMode="decimal"
            defaultValue={centsToInput(p?.costCents)}
            description="Used for profit"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {trackInventory ? (
            <TextField
              label="Stock"
              name="stock"
              inputMode="numeric"
              defaultValue={p?.stock?.toString() ?? ""}
              description="Blank = unlimited"
            />
          ) : null}
          <TextField
            label="Sort order"
            name="sortOrder"
            inputMode="numeric"
            defaultValue={String(p?.sortOrder ?? 0)}
            description="Lower shows first"
          />
          <TextField label="SKU (optional)" name="sku" defaultValue={p?.sku ?? ""} />
        </div>
        <TextAreaField label="Description (optional)" name="description" defaultValue={p?.description ?? t.description ?? ""} rows={2} />
        <SwitchField
          label="Show in store"
          description="Turn off to hide it without deleting"
          checked={active}
          onCheckedChange={(c) => setActive(c)}
        />
        <Btn type="submit" size="lg">
          Save product
        </Btn>
        {p ? (
          <Btn
            variant="ghost"
            className="text-destructive"
            onClick={async () => {
              if (!window.confirm(`Delete ${p.name} ${p.strength}?`)) return
              const res = await deleteProduct({ data: { id: p.id } })
              toast(res.hidden ? "Product has orders, so it was hidden instead" : "Product deleted")
              onSaved()
            }}
          >
            Delete product
          </Btn>
        ) : null}
      </form>
    </Sheet>
  )
}

type BulkProduct = { id: number; name: string; strength: string; listPriceCents: number; costCents: number | null }

function BulkSheet({
  open,
  ids,
  products,
  onClose,
  onDone,
}: {
  open: boolean
  ids: number[]
  products: BulkProduct[]
  onClose: () => void
  onDone: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<"set" | "percent">("set")
  const [field, setField] = useState<"list" | "cost">("list")
  const single = ids.length === 1 ? products[0] : undefined
  const title = single
    ? `Change price for ${[single.name, single.strength].filter(Boolean).join(" ")}`
    : `Change prices for ${ids.length} ${ids.length === 1 ? "product" : "products"}`

  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const v = formValues(e.currentTarget)
    try {
      if (single) {
        const list = parseMoney(v.listPrice)
        if (list === null) return setError("Enter a list price.")
        await bulkSetPrices({ data: { ids, listPriceCents: list, costCents: parseMoney(v.cost) } })
      } else if (mode === "set") {
        const cents = parseMoney(v.amount)
        if (cents === null) return setError("Enter an amount, like 49.50.")
        await bulkSetPrices({ data: field === "cost" ? { ids, costCents: cents } : { ids, listPriceCents: cents } })
      } else {
        const percent = Number(v.percent)
        if (!Number.isFinite(percent) || percent === 0) return setError("Enter a percent, like 10 or -5.")
        await bulkAdjustPrices({ data: { ids, field: field === "cost" ? "costCents" : "listPriceCents", percent } })
      }
      toast.success(single ? "Price updated" : "Prices updated")
      onDone()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={title}>
      <form key={ids.join(",")} className="flex flex-col gap-4 pb-4" onSubmit={run}>
        {error ? <Alert>{error}</Alert> : null}
        {single ? (
          <>
            <TextField label="List price ($)" name="listPrice" inputMode="decimal" defaultValue={centsToInput(single.listPriceCents)} required />
            <TextField label="Cost ($)" name="cost" inputMode="decimal" defaultValue={centsToInput(single.costCents)} placeholder="Leave blank if unknown" />
          </>
        ) : (
          <>
            <Segmented
              label="How to change"
              value={mode}
              onChange={setMode}
              options={[
                { value: "set", label: "Set to $" },
                { value: "percent", label: "Change by %" },
              ]}
            />
            <Segmented
              label="Which price"
              value={field}
              onChange={setField}
              options={[
                { value: "list", label: "List price" },
                { value: "cost", label: "Cost" },
              ]}
            />
            {mode === "set" ? (
              <TextField
                key="amount"
                label={field === "cost" ? "New cost ($)" : "New list price ($)"}
                name="amount"
                inputMode="decimal"
                placeholder="49.50"
                required
              />
            ) : (
              <TextField key="percent" label="Change by %" name="percent" inputMode="decimal" placeholder="10 raises 10%, -5 lowers 5%" required />
            )}
          </>
        )}
        {field === "list" || single ? (
          <p className="text-xs text-muted-foreground">
            Customers with percent-off pricing follow the new list price. Fixed customer prices don't change.
          </p>
        ) : null}
        <Btn type="submit" size="lg">
          Save
        </Btn>
      </form>
    </Sheet>
  )
}
