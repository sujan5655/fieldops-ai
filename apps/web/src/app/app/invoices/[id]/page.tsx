"use client";
import { Ban, Banknote, ExternalLink, Link2, Pencil, Printer, Send } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { InvoiceBadge } from "@/components/app/badges";
import { DocumentSheet, LineItemsEditor, TotalsBlock, fromEditable, toEditable, totalsOf, type EditableLine } from "@/components/app/billing";
import { Badge, Button, ErrorState, Field, Input, Modal, Panel, PanelHeader, Select, Skeleton, Textarea } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useInvoiceQuery, useIssueInvoiceMutation, useRecordPaymentMutation, useUpdateInvoiceMutation, useVoidInvoiceMutation } from "@/lib/endpoints";
import { can, dt, METHOD_LABEL, money, num } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Invoice, PaymentMethod } from "@/lib/types";

export default function InvoiceDetail() {
  const { id } = useParams<{ id: string }>();
  const { role } = useSession();
  const { data: inv, isLoading, error, refetch } = useInvoiceQuery(id);
  const [issue, { isLoading: issuing }] = useIssueInvoiceMutation();
  const [voidInv] = useVoidInvoiceMutation();
  const [paying, setPaying] = useState(false);
  const [editing, setEditing] = useState(false);
  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (isLoading || !inv) return <Skeleton className="h-[600px]" />;
  const balance = num(inv.total) - num(inv.amountPaid);
  const finance = can.finance(role);
  const open = ["ISSUED", "PARTIALLY_PAID", "OVERDUE"].includes(inv.status);

  return (
    <div>
      <div className="print:hidden">
        <Link href="/app/invoices" className="mb-2 inline-block text-[13px] text-muted hover:text-ink">← Invoices</Link>
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3"><InvoiceBadge status={inv.status} />{inv.workOrder ? <Link href={`/app/work-orders/${inv.workOrder.id}`} className="text-[13px] text-pine hover:underline">Job {inv.workOrder.number}</Link> : null}{inv.quotation ? <Link href={`/app/quotes/${inv.quotation.id}`} className="text-[13px] text-pine hover:underline">From {inv.quotation.number}</Link> : null}</div>
            <h1 className="font-wide mt-2 text-[26px] font-semibold">{inv.number} · {inv.customer.name}</h1>
            <p className="mt-1 text-sm text-muted">{open ? <>Balance <span className="tnum font-medium text-ink">{money(balance, { decimals: true })}</span> due {new Date(inv.dueDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</> : inv.status === "PAID" ? "Paid in full" : inv.status === "DRAFT" ? "Draft — not visible to the customer yet" : "Voided"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print / PDF</Button>
            {inv.status === "DRAFT" && finance ? <>
              <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit lines</Button>
              <Button loading={issuing} icon={<Send className="size-4" />} onClick={() => issue(inv.id).unwrap().then(() => toast.success("Invoice issued")).catch((e) => toast.error(errorMessage(e)))}>Issue invoice</Button>
            </> : null}
            {open && inv.payLink ? <>
              <Button variant="secondary" icon={<Link2 className="size-4" />} onClick={() => { void navigator.clipboard.writeText(inv.payLink!); toast.success("Payment link copied — share it on WhatsApp or SMS"); }}>Copy pay link</Button>
              <a href={inv.payLink} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-panel px-4 text-sm font-medium hover:bg-paper"><ExternalLink className="size-4" />Customer view</a>
            </> : null}
            {open && finance ? <Button icon={<Banknote className="size-4" />} onClick={() => setPaying(true)}>Record payment</Button> : null}
            {finance && num(inv.amountPaid) === 0 && inv.status !== "VOID" ? <Button variant="ghost" icon={<Ban className="size-4" />} onClick={() => { if (confirm(`Void ${inv.number}? This can't be undone.`)) void voidInv(inv.id).unwrap().then(() => toast.success("Invoice voided")).catch((e) => toast.error(errorMessage(e))); }}>Void</Button> : null}
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        {editing ? <EditLines inv={inv} onDone={() => setEditing(false)} /> : (
          <DocumentSheet
            kind="Tax invoice" number={inv.number} org={inv.organization} customer={inv.customer} issueDate={inv.issueDate} secondDate={inv.dueDate} secondLabel="Due"
            items={inv.items} notes={inv.notes}
            totals={{ subtotal: num(inv.subtotal), discount: num(inv.discount), taxRate: num(inv.taxRate), tax: num(inv.taxAmount), total: num(inv.total), paid: num(inv.amountPaid) }}
            stamp={inv.status === "PAID" ? <span className="rotate-[-8deg] rounded-md border-2 border-pine px-3 py-1 text-lg font-bold tracking-wide text-pine">PAID</span> : inv.status === "VOID" ? <span className="rounded-md border-2 border-rust px-3 py-1 text-lg font-bold text-rust">VOID</span> : null}
            footer="Pay online with Khalti, eSewa or card using the link on this invoice, or by bank transfer quoting the invoice number."
          />
        )}
        <aside className="space-y-6 print:hidden">
          <Panel>
            <PanelHeader title="Payments" />
            <ul className="divide-y divide-line">
              {inv.payments.map((p) => (
                <li key={p.id} className="px-5 py-3 text-[13px]">
                  <div className="flex items-center justify-between"><span className="font-medium">{METHOD_LABEL[p.method]}</span><span className="tnum font-medium">{money(p.amount, { decimals: true })}</span></div>
                  <div className="mt-0.5 flex items-center justify-between text-muted">
                    <span>{p.paidAt ? dt(p.paidAt) : dt(p.createdAt)}{p.receiptNumber ? ` · ${p.receiptNumber}` : ""}</span>
                    {p.status !== "COMPLETED" ? <Badge tone={p.status === "FAILED" ? "rust" : "neutral"}>{p.status.toLowerCase()}</Badge> : null}
                  </div>
                  {p.reference ? <p className="text-[12px] text-faint">Ref {p.reference}</p> : null}
                </li>
              ))}
              {!inv.payments.length ? <li className="px-5 py-5 text-sm text-muted">No payments yet.</li> : null}
            </ul>
          </Panel>
          {inv.workOrder?.aiSummary ? <Panel className="p-5 text-[13px]"><p className="mb-1 font-medium">Work summary</p><p className="leading-relaxed text-ink-3">{inv.workOrder.aiSummary}</p></Panel> : null}
        </aside>
      </div>
      <PaymentDialog open={paying} onClose={() => setPaying(false)} inv={inv} balance={balance} />
    </div>
  );
}

function EditLines({ inv, onDone }: { inv: Invoice; onDone: () => void }) {
  const [lines, setLines] = useState<EditableLine[]>(inv.items.map(toEditable));
  const [discount, setDiscount] = useState(String(num(inv.discount)));
  const [notes, setNotes] = useState(inv.notes ?? "");
  const [save, { isLoading }] = useUpdateInvoiceMutation();
  const t = totalsOf(lines, num(inv.taxRate), Number(discount) || 0);
  return (
    <Panel>
      <PanelHeader title="Edit draft" />
      <div className="space-y-5 p-5">
        <LineItemsEditor lines={lines} onChange={setLines} />
        <div className="flex flex-wrap items-end justify-between gap-6 border-t border-line pt-5">
          <Field label="Discount (Rs)" htmlFor="d"><Input id="d" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-32" /></Field>
          <TotalsBlock subtotal={t.subtotal} discount={t.discount} taxRate={num(inv.taxRate)} tax={t.tax} total={t.total} />
        </div>
        <Field label="Notes" htmlFor="n"><Textarea id="n" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onDone}>Cancel</Button>
          <Button loading={isLoading} onClick={async () => {
            try { await save({ id: inv.id, items: lines.map(fromEditable).filter((l) => l.description), discount: Number(discount) || 0, notes: notes || null }).unwrap(); toast.success("Draft saved"); onDone(); } catch (e) { toast.error(errorMessage(e)); }
          }}>Save draft</Button>
        </div>
      </div>
    </Panel>
  );
}

function PaymentDialog({ open, onClose, inv, balance }: { open: boolean; onClose: () => void; inv: Invoice; balance: number }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [record, { isLoading }] = useRecordPaymentMutation();
  useEffect(() => { if (open) { setAmount(balance.toFixed(2)); setReference(""); } }, [open, balance]);
  return (
    <Modal open={open} onClose={onClose} title={`Record payment for ${inv.number}`} description={`Balance ${money(balance, { decimals: true })}`} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button loading={isLoading} onClick={async () => {
        try { const p = await record({ id: inv.id, amount: Number(amount), method, reference: reference || undefined }).unwrap(); toast.success(`Payment recorded · receipt ${p.receiptNumber}`); onClose(); } catch (e) { toast.error(errorMessage(e)); }
      }}>Record payment</Button>
    </>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (Rs)" htmlFor="pa"><Input id="pa" type="number" min={0.01} step="0.01" max={balance} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Method" htmlFor="pm"><Select id="pm" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>{(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</Select></Field>
        <Field label="Reference (optional)" htmlFor="pr" className="sm:col-span-2" hint="Transaction ID, cheque number or bank reference."><Input id="pr" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
