"use client";
import { CheckCircle2, CreditCard, Printer } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { DocumentSheet } from "@/components/app/billing";
import { PortalFrame } from "@/components/app/portal-frame";
import { Button, Panel, Spinner, cn } from "@/components/ui";
import { money, num } from "@/lib/format";
import { postPublic, usePublic } from "@/lib/public";
import type { Invoice } from "@/lib/types";

type PublicInvoice = Invoice & { balance: number; gateways: { gateway: "KHALTI" | "ESEWA" | "STRIPE"; mode: string }[] };
type Checkout = { type: "redirect"; url: string } | { type: "form"; action: string; fields: Record<string, string> };

const GATEWAY: Record<string, { label: string; hint: string; color: string }> = {
  KHALTI: { label: "Khalti", hint: "Wallet, mobile banking, cards", color: "#5C2D91" },
  ESEWA: { label: "eSewa", hint: "eSewa wallet", color: "#60BB46" },
  STRIPE: { label: "Card", hint: "Visa, Mastercard (Stripe)", color: "#3A6FC4" },
};

function InvoiceView() {
  const { token } = useParams<{ token: string }>();
  const outcome = useSearchParams().get("payment");
  const { data: inv, error, loading } = usePublic<PublicInvoice>(`invoices/${token}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (loading) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;
  if (error || !inv) return <PortalFrame><Panel className="p-8 text-center"><p className="font-semibold">Invoice not found</p></Panel></PortalFrame>;

  async function pay(gateway: string) {
    setBusy(gateway); setErr(null);
    try {
      const c = await postPublic<Checkout>(`invoices/${token}/pay`, { gateway });
      if (c.type === "redirect") { window.location.href = c.url; return; }
      // eSewa expects a form POST with signed fields.
      const form = document.createElement("form");
      form.method = "POST"; form.action = c.action;
      Object.entries(c.fields).forEach(([k, v]) => { const i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = v; form.appendChild(i); });
      document.body.appendChild(form); form.submit();
    } catch (e) { setErr((e as Error).message); setBusy(null); }
  }

  return (
    <PortalFrame business={inv.organization?.name} phone={inv.organization?.phone}>
      {outcome === "paid" || inv.status === "PAID" ? (
        <Panel className="mb-6 flex items-center gap-3 border-pine/40 bg-pine-soft/50 p-4"><CheckCircle2 className="size-6 text-pine" /><div><p className="font-semibold">Payment received</p><p className="text-sm text-ink-3">Thank you. A receipt has been recorded against {inv.number}.</p></div></Panel>
      ) : outcome === "failed" || outcome === "cancelled" ? (
        <Panel className="mb-6 border-rust/30 bg-rust-soft p-4 text-sm text-rust">The payment {outcome === "failed" ? "didn't go through" : "was cancelled"}. You haven&apos;t been charged — try again or choose another method.</Panel>
      ) : null}

      {inv.balance > 0 ? (
        <Panel className="mb-6 p-5 print:hidden">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">Amount due</p>
            <p className="font-wide tnum text-2xl font-semibold">{money(inv.balance, { decimals: true })}</p>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {inv.gateways.map((g) => (
              <button key={g.gateway} disabled={Boolean(busy)} onClick={() => pay(g.gateway)} className={cn("flex items-center gap-3 rounded-lg border border-line-strong p-3 text-left transition-colors hover:border-ink disabled:opacity-60", busy === g.gateway && "border-ink")}>
                <span className="grid size-9 shrink-0 place-items-center rounded-md text-[13px] font-bold text-white" style={{ background: GATEWAY[g.gateway].color }}>{g.gateway === "STRIPE" ? <CreditCard className="size-4" /> : GATEWAY[g.gateway].label[0]}</span>
                <span className="min-w-0"><span className="block text-sm font-semibold">{busy === g.gateway ? "Redirecting…" : GATEWAY[g.gateway].label}</span><span className="block truncate text-[11.5px] text-muted">{g.mode === "live" ? GATEWAY[g.gateway].hint : g.mode === "sandbox" ? "Sandbox (test money)" : "Demo checkout"}</span></span>
              </button>
            ))}
          </div>
          {err ? <p className="mt-3 text-sm text-rust">{err}</p> : null}
        </Panel>
      ) : null}

      <DocumentSheet
        kind="Tax invoice" number={inv.number} org={inv.organization} customer={inv.customer} issueDate={inv.issueDate} secondDate={inv.dueDate} secondLabel="Due"
        items={inv.items} notes={inv.notes}
        totals={{ subtotal: num(inv.subtotal), discount: num(inv.discount), taxRate: num(inv.taxRate), tax: num(inv.taxAmount), total: num(inv.total), paid: num(inv.amountPaid) }}
      />
      <div className="mt-4 text-center print:hidden"><Button variant="ghost" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print or save as PDF</Button></div>
    </PortalFrame>
  );
}

export default function Page() { return <Suspense><InvoiceView /></Suspense>; }
