"use client";
import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Input, Select, cn } from "@/components/ui";
import { d, money, num } from "@/lib/format";
import type { Customer, LineItem, OrgInfo } from "@/lib/types";
import { LogoMark } from "./logo";

export interface EditableLine { kind: LineItem["kind"]; description: string; quantity: string; unitPrice: string }

export const toEditable = (l: LineItem): EditableLine => ({ kind: l.kind, description: l.description, quantity: String(num(l.quantity)), unitPrice: String(num(l.unitPrice)) });
export const fromEditable = (l: EditableLine) => ({ kind: l.kind, description: l.description.trim(), quantity: Number(l.quantity) || 0, unitPrice: Number(l.unitPrice) || 0 });

export function totalsOf(lines: EditableLine[], taxRate: number, discount: number) {
  const subtotal = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0);
  const disc = Math.min(Math.max(discount, 0), subtotal);
  const tax = ((subtotal - disc) * taxRate) / 100;
  return { subtotal, discount: disc, tax, total: subtotal - disc + tax };
}

export function LineItemsEditor({ lines, onChange }: { lines: EditableLine[]; onChange: (l: EditableLine[]) => void }) {
  const update = (i: number, patch: Partial<EditableLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div>
      <div className="hidden grid-cols-[110px_1fr_90px_120px_110px_36px] gap-2 px-1 pb-2 text-xs text-muted md:grid">
        <span>Type</span><span>Description</span><span className="text-right">Qty</span><span className="text-right">Unit price</span><span className="text-right">Amount</span><span />
      </div>
      <ul className="space-y-2">
        {lines.map((l, i) => (
          <li key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-line p-2 md:grid-cols-[110px_1fr_90px_120px_110px_36px] md:border-0 md:p-0">
            <Select value={l.kind} onChange={(e) => update(i, { kind: e.target.value as LineItem["kind"] })} className="h-9 text-[13px]" aria-label="Line type">
              <option value="SERVICE">Service</option><option value="LABOR">Labour</option><option value="PART">Part</option><option value="OTHER">Other</option>
            </Select>
            <Input value={l.description} onChange={(e) => update(i, { description: e.target.value })} placeholder="Description" className="col-span-2 h-9 md:col-span-1" aria-label="Description" />
            <Input type="number" step="any" min={0} value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} className="h-9 text-right tnum" aria-label="Quantity" />
            <Input type="number" step="any" min={0} value={l.unitPrice} onChange={(e) => update(i, { unitPrice: e.target.value })} className="h-9 text-right tnum" aria-label="Unit price" />
            <span className="tnum self-center text-right text-sm font-medium">{money((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0))}</span>
            <button type="button" onClick={() => onChange(lines.filter((_, j) => j !== i))} className="grid size-9 place-items-center justify-self-end rounded-md text-faint hover:bg-rust-soft hover:text-rust" aria-label="Remove line"><Trash2 className="size-4" /></button>
          </li>
        ))}
      </ul>
      <Button type="button" size="sm" variant="ghost" className="mt-2" icon={<Plus className="size-4" />} onClick={() => onChange([...lines, { kind: "SERVICE", description: "", quantity: "1", unitPrice: "0" }])}>Add line</Button>
    </div>
  );
}

export function TotalsBlock({ subtotal, discount, taxRate, tax, total, paid, className }: { subtotal: number; discount: number; taxRate: number; tax: number; total: number; paid?: number; className?: string }) {
  const row = (l: ReactNode, v: ReactNode, strong?: boolean) => (
    <div className={cn("flex justify-between gap-8 py-1", strong && "border-t border-ink/80 pt-2 text-[15px] font-semibold")}><span className={strong ? "" : "text-muted"}>{l}</span><span className="tnum">{v}</span></div>
  );
  return (
    <div className={cn("ml-auto w-full max-w-xs text-sm", className)}>
      {row("Subtotal", money(subtotal, { decimals: true }))}
      {discount ? row("Discount", `− ${money(discount, { decimals: true })}`) : null}
      {row(`VAT ${taxRate}%`, money(tax, { decimals: true }))}
      {row("Total", money(total, { decimals: true }), true)}
      {paid != null && paid > 0 ? <>{row("Paid", `− ${money(paid, { decimals: true })}`)}{row("Balance due", money(total - paid, { decimals: true }), true)}</> : null}
    </div>
  );
}

/** Printable invoice / quotation sheet. */
export function DocumentSheet({
  kind, number, org, customer, issueDate, secondDate, secondLabel, items, totals, notes, stamp, footer,
}: {
  kind: "Tax invoice" | "Quotation" | "Receipt"; number: string; org?: OrgInfo; customer: Customer; issueDate: string; secondDate?: string; secondLabel?: string;
  items: LineItem[]; totals: { subtotal: number; discount: number; taxRate: number; tax: number; total: number; paid?: number }; notes?: string | null; stamp?: ReactNode; footer?: ReactNode;
}) {
  return (
    <article className="relative mx-auto max-w-[820px] rounded-xl border border-line bg-white p-8 shadow-[var(--shadow-card)] print:border-0 print:p-0 print:shadow-none sm:p-12">
      {stamp ? <div className="absolute right-8 top-8 sm:right-12 sm:top-12">{stamp}</div> : null}
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex items-start gap-3">
          <LogoMark size={40} />
          <div className="text-[13px] leading-relaxed">
            <p className="text-[15px] font-semibold">{org?.name}</p>
            {org?.address ? <p className="text-muted">{org.address}{org.city ? `, ${org.city}` : ""}</p> : null}
            <p className="text-muted">{[org?.phone, org?.email].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
      </header>
      <div className="mt-10 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-[13px] text-muted">{kind}</p>
          <p className="font-wide tnum text-[28px] font-semibold leading-none">{number}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-[13px]">
          <dt className="text-muted">Date</dt><dd className="tnum text-right">{d(issueDate)}</dd>
          {secondDate ? <><dt className="text-muted">{secondLabel}</dt><dd className="tnum text-right">{d(secondDate)}</dd></> : null}
        </dl>
      </div>
      <div className="mt-8 rounded-lg bg-paper px-5 py-4 text-[13.5px] print:bg-transparent print:px-0">
        <p className="text-[12px] text-muted">Billed to</p>
        <p className="mt-0.5 font-semibold">{customer.name}</p>
        <p className="text-ink-3">{customer.address}{customer.city ? `, ${customer.city}` : ""}</p>
        <p className="text-ink-3">{[customer.phone, customer.email].filter(Boolean).join(" · ")}</p>
      </div>
      <table className="mt-8 w-full text-sm">
        <thead><tr className="border-b border-ink/80 text-left text-[12px] text-muted"><th className="py-2 font-medium">Description</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Rate</th><th className="py-2 text-right font-medium">Amount</th></tr></thead>
        <tbody>
          {items.map((l, i) => (
            <tr key={l.id ?? i} className="border-b border-line">
              <td className="py-2.5 pr-4"><span>{l.description}</span><span className="ml-2 text-[11px] text-faint">{({ LABOR: "labour", PART: "part", SERVICE: "service", OTHER: "" } as const)[l.kind]}</span></td>
              <td className="tnum py-2.5 text-right">{num(l.quantity)}</td>
              <td className="tnum py-2.5 text-right">{money(l.unitPrice, { decimals: true, currency: false })}</td>
              <td className="tnum py-2.5 text-right">{money(num(l.quantity) * num(l.unitPrice), { decimals: true, currency: false })}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <TotalsBlock className="mt-6" {...totals} />
      {notes ? <div className="mt-8 border-t border-line pt-4 text-[13px] leading-relaxed text-ink-3"><p className="mb-1 text-[12px] text-muted">Notes</p>{notes}</div> : null}
      {footer ? <div className="mt-8 text-[12px] text-muted">{footer}</div> : null}
    </article>
  );
}
