"use client";
import { Check, Pencil, Printer, Receipt, Send, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AiMark, QuoteBadge } from "@/components/app/badges";
import { DocumentSheet } from "@/components/app/billing";
import { QuoteEditor } from "@/components/app/quote-editor";
import { Button, ButtonLink, ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useConvertQuoteMutation, useQuoteQuery, useQuoteStatusMutation } from "@/lib/endpoints";
import { num } from "@/lib/format";

export default function QuoteDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: q, isLoading, error, refetch } = useQuoteQuery(id);
  const [setStatus, { isLoading: saving }] = useQuoteStatusMutation();
  const [convert, { isLoading: converting }] = useConvertQuoteMutation();
  const [editing, setEditing] = useState(false);

  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (isLoading || !q) return <Skeleton className="h-[600px]" />;
  if (editing) return <div><PageHeader title={`Edit ${q.number}`} /><QuoteEditor quote={q} /><Button variant="ghost" className="mt-4" onClick={() => setEditing(false)}>Cancel editing</Button></div>;

  const act = async (status: "SENT" | "APPROVED" | "REJECTED" | "DRAFT", msg: string) => {
    try { await setStatus({ id: q.id, status }).unwrap(); toast.success(msg); } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div>
      <div className="print:hidden">
        <Link href="/app/quotes" className="mb-2 inline-block text-[13px] text-muted hover:text-ink">← Quotations</Link>
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3"><QuoteBadge status={q.status} />{q.aiGenerated ? <AiMark /> : null}{q.workOrder ? <Link href={`/app/work-orders/${q.workOrder.id}`} className="text-[13px] text-pine hover:underline">For {q.workOrder.number}</Link> : null}</div>
            <h1 className="font-wide mt-2 text-[26px] font-semibold">{q.title}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print / PDF</Button>
            {["DRAFT", "SENT"].includes(q.status) ? <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit</Button> : null}
            {q.status === "DRAFT" || q.status === "EXPIRED" ? <Button loading={saving} icon={<Send className="size-4" />} onClick={() => act("SENT", "Marked as sent")}>Mark as sent</Button> : null}
            {q.status === "SENT" ? <>
              <Button variant="danger" loading={saving} icon={<X className="size-4" />} onClick={() => act("REJECTED", "Marked declined")}>Declined</Button>
              <Button loading={saving} icon={<Check className="size-4" />} onClick={() => act("APPROVED", "Quote approved")}>Customer approved</Button>
            </> : null}
            {q.status === "APPROVED" ? <Button loading={converting} icon={<Receipt className="size-4" />} onClick={async () => {
              try { const inv = await convert(q.id).unwrap(); toast.success(`Invoice ${inv.number} issued`); router.push(`/app/invoices/${inv.id}`); } catch (e) { toast.error(errorMessage(e)); }
            }}>Convert to invoice</Button> : null}
            {q.invoice ? <ButtonLink href={`/app/invoices/${q.invoice.id}`} variant="primary">View {q.invoice.number}</ButtonLink> : null}
          </div>
        </div>
      </div>
      <DocumentSheet
        kind="Quotation" number={q.number} org={q.organization} customer={q.customer} issueDate={q.issueDate} secondDate={q.validUntil} secondLabel="Valid until"
        items={q.items} notes={q.notes}
        totals={{ subtotal: num(q.subtotal), discount: num(q.discount), taxRate: num(q.taxRate), tax: num(q.taxAmount), total: num(q.total) }}
        footer="This quotation is an estimate. Final parts may vary after on-site diagnosis; we will confirm any change before proceeding."
      />
    </div>
  );
}
