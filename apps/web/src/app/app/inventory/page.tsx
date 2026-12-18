"use client";
import { AlertTriangle, Boxes, PackagePlus, Plus, Search, SlidersHorizontal } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Empty, ErrorState, Field, Input, Modal, PageHeader, Pagination, Panel, Segmented, Select, Skeleton, Table, Td, Th } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAdjustStockMutation, useCreateItemMutation, useInventoryQuery, useStockLedgerQuery } from "@/lib/endpoints";
import { ago, compactMoney, money, num } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { InventoryItem } from "@/lib/types";

export default function Inventory() {
  const params = useSearchParams();
  const { role } = useSession();
  const [view, setView] = useState<"stock" | "ledger">("stock");
  const [low, setLow] = useState(params.get("low") === "1");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [adjust, setAdjust] = useState<InventoryItem | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(search), 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => setPage(1), [q, low, category]);
  const { data, isLoading, error, refetch } = useInventoryQuery({ search: q, low: low ? 1 : undefined, category, page, pageSize: 30 });
  const canEdit = role !== "TECHNICIAN";

  return (
    <div>
      <PageHeader title="Inventory" description="Parts and materials across your store and vans." actions={canEdit ? <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Add item</Button> : null} />
      {data ? (
        <Panel className="mb-6 grid grid-cols-3 gap-px overflow-hidden bg-line [&>*]:bg-panel">
          <div className="px-5 py-4"><p className="text-[13px] text-muted">Stock value (at cost)</p><p className="font-wide tnum mt-1 text-xl font-semibold">{compactMoney(data.summary.stockValue)}</p></div>
          <div className="px-5 py-4"><p className="text-[13px] text-muted">Active items</p><p className="font-wide tnum mt-1 text-xl font-semibold">{data.summary.totalItems}</p></div>
          <button className="px-5 py-4 text-left hover:bg-paper" onClick={() => { setView("stock"); setLow(true); }}><p className="text-[13px] text-muted">Below reorder level</p><p className={`font-wide tnum mt-1 text-xl font-semibold ${data.summary.lowStock ? "text-rust" : ""}`}>{data.summary.lowStock}</p></button>
        </Panel>
      ) : null}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={view} onChange={setView} options={[{ value: "stock", label: "Stock" }, { value: "ledger", label: "Movements" }]} />
        {view === "stock" ? <>
          <Segmented value={low ? "low" : "all"} onChange={(v) => setLow(v === "low")} options={[{ value: "all", label: "All items" }, { value: "low", label: "Low stock" }]} />
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-44" aria-label="Category">
            <option value="">All categories</option>{data?.categories.map((c) => <option key={c.category} value={c.category}>{c.category} ({c.count})</option>)}
          </Select>
          <div className="relative ml-auto w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, SKU or supplier" className="pl-9" aria-label="Search inventory" />
          </div>
        </> : null}
      </div>

      {view === "ledger" ? <Ledger /> : error ? <ErrorState message={errorMessage(error)} onRetry={refetch} /> : (
        <Panel>
          <Table>
            <thead><tr><Th>Item</Th><Th>Category</Th><Th>Location</Th><Th className="text-right">In stock</Th><Th className="text-right">Reorder at</Th><Th className="text-right">Cost</Th><Th className="text-right">Price</Th>{canEdit ? <Th /> : null}</tr></thead>
            <tbody>
              {isLoading ? Array.from({ length: 8 }, (_, i) => <tr key={i}><Td colSpan={8}><Skeleton className="h-5" /></Td></tr>) : null}
              {data?.items.map((i) => (
                <tr key={i.id} className="hover:bg-paper/60">
                  <Td><p className="font-medium">{i.name}</p><p className="text-xs text-muted">{i.sku}{i.supplier ? ` · ${i.supplier}` : ""}</p></Td>
                  <Td className="text-[13px]">{i.category}</Td>
                  <Td className="text-[13px] text-muted">{i.location ?? "—"}</Td>
                  <Td className="text-right"><span className={`tnum font-medium ${i.isLow ? "text-rust" : ""}`}>{num(i.quantity)} {i.unit}</span>{i.isLow ? <Badge tone="rust" className="ml-2"><AlertTriangle className="size-3" />Low</Badge> : null}</Td>
                  <Td className="tnum text-right text-muted">{num(i.reorderLevel)}</Td>
                  <Td className="tnum text-right text-muted">{money(i.costPrice)}</Td>
                  <Td className="tnum text-right">{num(i.sellPrice) ? money(i.sellPrice) : <span className="text-faint">Not billed</span>}</Td>
                  {canEdit ? <Td className="text-right"><Button size="sm" variant="ghost" icon={<SlidersHorizontal className="size-3.5" />} onClick={() => setAdjust(i)}>Stock</Button></Td> : null}
                </tr>
              ))}
            </tbody>
          </Table>
          {data && data.items.length === 0 ? <Empty icon={<Boxes className="size-5" />} title={low ? "Nothing is running low" : "No items match"} /> : null}
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
        </Panel>
      )}
      <AdjustDialog item={adjust} onClose={() => setAdjust(null)} />
      <NewItemDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function Ledger() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useStockLedgerQuery({ page, pageSize: 30 });
  const tone = { PURCHASE: "pine", USAGE: "sky", RETURN: "plum", ADJUSTMENT: "neutral" } as const;
  return (
    <Panel>
      <Table>
        <thead><tr><Th>When</Th><Th>Item</Th><Th>Type</Th><Th className="text-right">Change</Th><Th className="text-right">Balance</Th><Th>Reference</Th><Th>By</Th></tr></thead>
        <tbody>
          {isLoading ? <tr><Td colSpan={7}><Skeleton className="h-40" /></Td></tr> : null}
          {data?.items.map((t) => (
            <tr key={t.id}>
              <Td className="whitespace-nowrap text-[13px] text-muted">{ago(t.createdAt)}</Td>
              <Td><span className="font-medium">{t.item.name}</span></Td>
              <Td><Badge tone={tone[t.type as keyof typeof tone] ?? "neutral"}>{t.type.toLowerCase()}</Badge></Td>
              <Td className={`tnum text-right font-medium ${num(t.quantity) < 0 ? "text-rust" : "text-pine"}`}>{num(t.quantity) > 0 ? "+" : ""}{num(t.quantity)} {t.item.unit}</Td>
              <Td className="tnum text-right text-muted">{num(t.balanceAfter)}</Td>
              <Td className="text-[13px]">{t.reference ?? t.note ?? "—"}</Td>
              <Td className="text-[13px] text-muted">{t.createdBy ? t.createdBy.firstName : "—"}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
    </Panel>
  );
}

function AdjustDialog({ item, onClose }: { item: InventoryItem | null; onClose: () => void }) {
  const [mode, setMode] = useState<"PURCHASE" | "ADJUSTMENT">("PURCHASE");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [cost, setCost] = useState("");
  const [adjust, { isLoading }] = useAdjustStockMutation();
  useEffect(() => { if (item) { setMode("PURCHASE"); setQty(""); setNote(""); setCost(String(num(item.costPrice))); } }, [item]);
  if (!item) return null;
  return (
    <Modal open onClose={onClose} title={item.name} description={`${num(item.quantity)} ${item.unit} in stock`} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button loading={isLoading} disabled={!qty || Number(qty) === 0} onClick={async () => {
        try {
          await adjust({ id: item.id, type: mode, quantity: Number(qty), note: note || undefined, unitCost: mode === "PURCHASE" && cost ? Number(cost) : undefined }).unwrap();
          toast.success(mode === "PURCHASE" ? "Stock received" : "Stock adjusted"); onClose();
        } catch (e) { toast.error(errorMessage(e)); }
      }}>{mode === "PURCHASE" ? "Receive stock" : "Save adjustment"}</Button>
    </>}>
      <Segmented className="mb-4" value={mode} onChange={setMode} options={[{ value: "PURCHASE", label: "Receive purchase" }, { value: "ADJUSTMENT", label: "Correct count" }]} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={mode === "PURCHASE" ? `Quantity received (${item.unit})` : `Change (+/−, ${item.unit})`} htmlFor="aq"><Input id="aq" type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        {mode === "PURCHASE" ? <Field label="Unit cost (Rs)" htmlFor="ac"><Input id="ac" type="number" min={0} value={cost} onChange={(e) => setCost(e.target.value)} /></Field> : null}
        <Field label={mode === "PURCHASE" ? "Supplier bill no. / note" : "Reason"} htmlFor="an" className="sm:col-span-2"><Input id="an" value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === "PURCHASE" ? "Bill #4471" : "Damaged in van, stock count…"} /></Field>
      </div>
    </Modal>
  );
}

function NewItemDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState({ sku: "", name: "", category: "", unit: "pcs", quantity: "0", reorderLevel: "5", costPrice: "", sellPrice: "", location: "", supplier: "" });
  const [create, { isLoading }] = useCreateItemMutation();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Modal open={open} onClose={onClose} width={600} title="Add inventory item" footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button form="new-item" type="submit" loading={isLoading} icon={<PackagePlus className="size-4" />}>Add item</Button>
    </>}>
      <form id="new-item" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        try {
          await create({ ...form, quantity: Number(form.quantity), reorderLevel: Number(form.reorderLevel), costPrice: Number(form.costPrice || 0), sellPrice: Number(form.sellPrice || 0), location: form.location || null, supplier: form.supplier || null }).unwrap();
          toast.success("Item added"); onClose();
        } catch (er) { toast.error(errorMessage(er)); }
      }}>
        <Field label="Name" htmlFor="n" className="sm:col-span-2"><Input id="n" value={form.name} onChange={set("name")} required /></Field>
        <Field label="SKU" htmlFor="s"><Input id="s" value={form.sku} onChange={set("sku")} required placeholder="HV-R32" /></Field>
        <Field label="Category" htmlFor="c"><Input id="c" value={form.category} onChange={set("category")} required placeholder="HVAC parts" /></Field>
        <Field label="Unit" htmlFor="u"><Input id="u" value={form.unit} onChange={set("unit")} /></Field>
        <Field label="Opening quantity" htmlFor="q"><Input id="q" type="number" min={0} value={form.quantity} onChange={set("quantity")} /></Field>
        <Field label="Cost price (Rs)" htmlFor="cp"><Input id="cp" type="number" min={0} value={form.costPrice} onChange={set("costPrice")} /></Field>
        <Field label="Selling price (Rs)" htmlFor="sp"><Input id="sp" type="number" min={0} value={form.sellPrice} onChange={set("sellPrice")} /></Field>
        <Field label="Reorder level" htmlFor="r"><Input id="r" type="number" min={0} value={form.reorderLevel} onChange={set("reorderLevel")} /></Field>
        <Field label="Location" htmlFor="l"><Input id="l" value={form.location} onChange={set("location")} placeholder="Store rack B" /></Field>
        <Field label="Supplier" htmlFor="sup" className="sm:col-span-2"><Input id="sup" value={form.supplier} onChange={set("supplier")} /></Field>
      </form>
    </Modal>
  );
}
