"use client";
import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Field, Input, Panel, PanelHeader, Select, Textarea } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useCreateQuoteMutation, useCustomerQuery, useEstimateMutation, useSettingsQuery, useUpdateQuoteMutation, useWorkOrderQuery } from "@/lib/endpoints";
import { CATEGORIES, CATEGORY_LABEL, money, num } from "@/lib/format";
import type { Category, Customer, Quotation } from "@/lib/types";
import { AiMark } from "./badges";
import { LineItemsEditor, TotalsBlock, fromEditable, toEditable, totalsOf, type EditableLine } from "./billing";
import { CustomerPicker } from "./pickers";

export function QuoteEditor({ quote, customerId, workOrderId }: { quote?: Quotation; customerId?: string | null; workOrderId?: string | null }) {
  const router = useRouter();
  const { data: settings } = useSettingsQuery();
  const { data: presetCustomer } = useCustomerQuery(customerId ?? "", { skip: !customerId || Boolean(quote) });
  const { data: wo } = useWorkOrderQuery(workOrderId ?? "", { skip: !workOrderId });
  const [customer, setCustomer] = useState<Customer | null>(quote?.customer ?? null);
  const [title, setTitle] = useState(quote?.title ?? "");
  const [lines, setLines] = useState<EditableLine[]>(quote?.items.map(toEditable) ?? [{ kind: "SERVICE", description: "Site visit & diagnosis", quantity: "1", unitPrice: "500" }]);
  const [discount, setDiscount] = useState(String(num(quote?.discount ?? 0)));
  const [validDays, setValidDays] = useState("15");
  const [notes, setNotes] = useState(quote?.notes ?? "Prices include 1-year workmanship warranty. Parts carry manufacturer warranty.");
  const [aiCategory, setAiCategory] = useState<Category>("HVAC");
  const [aiText, setAiText] = useState("");
  const [aiUsed, setAiUsed] = useState(false);
  const [aiInfo, setAiInfo] = useState<{ basis: string; notes: string; source: string; low: number; high: number } | null>(null);
  const [estimate, { isLoading: estimating }] = useEstimateMutation();
  const [create, { isLoading: creating }] = useCreateQuoteMutation();
  const [update, { isLoading: updating }] = useUpdateQuoteMutation();

  useEffect(() => { if (presetCustomer && !customer) setCustomer(presetCustomer); }, [presetCustomer, customer]);
  useEffect(() => {
    if (wo && !quote) { setTitle((t) => t || wo.title); setAiCategory(wo.category); setAiText((t) => t || wo.description); if (!customer) setCustomer(wo.customer); }
  }, [wo, quote, customer]);

  const taxRate = num(quote?.taxRate ?? settings?.taxRate ?? 13);
  const t = totalsOf(lines, taxRate, Number(discount) || 0);

  async function runEstimate() {
    if (aiText.trim().length < 3) return toast.error("Describe the job for the estimate");
    try {
      const r = await estimate({ category: aiCategory, description: aiText, priority: wo?.priority }).unwrap();
      setLines(r.lines.map(toEditable));
      setAiInfo({ basis: r.basis, notes: r.notes, source: r.source, low: r.range.low, high: r.range.high });
      setAiUsed(true);
      if (!title) setTitle(`${CATEGORY_LABEL[aiCategory]} — ${aiText.slice(0, 50)}`);
      toast.success("Estimate drafted. Review the lines before sending.");
    } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <form className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]" onSubmit={async (e) => {
      e.preventDefault();
      if (!customer) return toast.error("Choose a customer");
      const items = lines.map(fromEditable).filter((l) => l.description);
      if (!items.length) return toast.error("Add at least one line");
      const body = { title, items, discount: Number(discount) || 0, validDays: Number(validDays) || 15, notes, workOrderId: workOrderId ?? quote?.workOrder?.id ?? null };
      try {
        const q = quote ? await update({ id: quote.id, ...body }).unwrap() : await create({ ...body, customerId: customer.id, aiGenerated: aiUsed }).unwrap();
        toast.success(quote ? "Quotation saved" : `${q.number} created`);
        router.push(`/app/quotes/${q.id}`);
      } catch (er) { toast.error(errorMessage(er)); }
    }}>
      <div className="space-y-6">
        <Panel className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Customer" className="sm:col-span-2">{quote ? <p className="font-medium">{quote.customer.name}</p> : <CustomerPicker value={customer} onChange={setCustomer} />}</Field>
          <Field label="Title" htmlFor="qt" className="sm:col-span-2"><Input id="qt" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} placeholder="e.g. Annual AMC — 6 split ACs" /></Field>
        </Panel>
        <Panel>
          <PanelHeader title="Line items" />
          <div className="p-5">
            <LineItemsEditor lines={lines} onChange={setLines} />
            <div className="mt-6 flex flex-wrap items-end justify-between gap-6 border-t border-line pt-5">
              <div className="flex gap-3">
                <Field label="Discount (Rs)" htmlFor="disc"><Input id="disc" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-32" /></Field>
                <Field label="Valid for" htmlFor="vd"><Select id="vd" value={validDays} onChange={(e) => setValidDays(e.target.value)} className="w-32"><option value="7">7 days</option><option value="15">15 days</option><option value="30">30 days</option></Select></Field>
              </div>
              <TotalsBlock subtotal={t.subtotal} discount={t.discount} taxRate={taxRate} tax={t.tax} total={t.total} />
            </div>
          </div>
        </Panel>
        <Panel className="p-5"><Field label="Terms & notes" htmlFor="qn"><Textarea id="qn" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></Panel>
      </div>
      <aside className="space-y-6">
        <Panel className="overflow-hidden">
          <header className="flex items-center gap-2 border-b border-line bg-amber-soft/50 px-5 py-3.5"><Sparkles className="size-4 text-amber-deep" /><h2 className="text-[15px] font-semibold">Estimate with AI</h2></header>
          <div className="space-y-3 p-5">
            <p className="text-[13px] text-muted">Drafts labour and parts from your past invoices for similar jobs, or the standard rate card.</p>
            <Select value={aiCategory} onChange={(e) => setAiCategory(e.target.value as Category)} aria-label="Service">{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select>
            <Textarea rows={4} value={aiText} onChange={(e) => setAiText(e.target.value)} placeholder="e.g. 1.5 ton inverter AC not cooling, probably needs gas refill and capacitor" aria-label="Job description" />
            <Button type="button" variant="amber" className="w-full" loading={estimating} onClick={runEstimate} icon={<Sparkles className="size-4" />}>Draft estimate</Button>
            {aiInfo ? (
              <div className="pop-in space-y-1.5 rounded-lg border border-amber/40 p-3 text-[12.5px]">
                <AiMark source={aiInfo.source} />
                <p className="font-medium">Range {money(aiInfo.low)} – {money(aiInfo.high)} before VAT</p>
                <p className="text-ink-3">{aiInfo.notes}</p>
              </div>
            ) : null}
          </div>
        </Panel>
        <Button type="submit" size="lg" className="w-full" loading={creating || updating}>{quote ? "Save changes" : "Create quotation"}</Button>
      </aside>
    </form>
  );
}
