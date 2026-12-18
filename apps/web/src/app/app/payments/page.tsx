"use client";
import { CreditCard } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Empty, PageHeader, Pagination, Panel, Segmented, Skeleton, Table, Td, Th } from "@/components/ui";
import { usePaymentsQuery } from "@/lib/endpoints";
import { dt, METHOD_LABEL, money } from "@/lib/format";
import type { PaymentMethod } from "@/lib/types";

// Fixed colour per method (validated categorical set) — colour follows the method, never its rank.
const METHOD_COLOR: Record<PaymentMethod, string> = { KHALTI: "#7a52c7", ESEWA: "#178A5B", BANK_TRANSFER: "#3A6FC4", CASH: "#b07a10", STRIPE: "#c4457e" };
const ORDER: PaymentMethod[] = ["KHALTI", "ESEWA", "BANK_TRANSFER", "CASH", "STRIPE"];

export default function Payments() {
  const [method, setMethod] = useState<"" | PaymentMethod>("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = usePaymentsQuery({ method, page, pageSize: 30 });
  const total = data?.byMethod.reduce((s, m) => s + m.total, 0) ?? 0;
  return (
    <div>
      <PageHeader title="Payments" description="Every rupee received, by channel." />
      {data ? (
        <Panel className="mb-6 overflow-hidden">
          <div className="flex h-2.5">
            {[...data.byMethod].sort((a, b) => ORDER.indexOf(a.method) - ORDER.indexOf(b.method)).map((m, i) => <span key={m.method} style={{ width: `${(m.total / total) * 100}%`, background: METHOD_COLOR[m.method] }} title={`${METHOD_LABEL[m.method]} ${money(m.total)}`} className={i ? "border-l-2 border-panel" : ""} />)}
          </div>
          <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-5 [&>*]:bg-panel">
            {[...data.byMethod].sort((a, b) => ORDER.indexOf(a.method) - ORDER.indexOf(b.method)).map((m) => (
              <div key={m.method} className="px-5 py-3.5">
                <p className="flex items-center gap-1.5 text-[13px] text-muted"><span className="size-2 rounded-sm" style={{ background: METHOD_COLOR[m.method] }} />{METHOD_LABEL[m.method]}</p>
                <p className="font-wide tnum mt-1 font-semibold">{money(m.total)}</p>
                <p className="text-[12px] text-muted">{m.count} payments · {Math.round((m.total / total) * 100)}%</p>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}
      <Segmented className="mb-4" value={method} onChange={(v) => { setMethod(v); setPage(1); }} options={[{ value: "", label: "All" }, ...(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => ({ value: m, label: METHOD_LABEL[m] }))]} />
      <Panel>
        <Table>
          <thead><tr><Th>Receipt</Th><Th>Customer</Th><Th>Invoice</Th><Th>Method</Th><Th>Reference</Th><Th>Date</Th><Th className="text-right">Amount</Th></tr></thead>
          <tbody>
            {isLoading ? <tr><Td colSpan={7}><Skeleton className="h-40" /></Td></tr> : null}
            {data?.items.map((p) => (
              <tr key={p.id}>
                <Td className="font-medium">{p.receiptNumber ?? <Badge tone={p.status === "FAILED" ? "rust" : "neutral"}>{p.status.toLowerCase()}</Badge>}</Td>
                <Td className="text-[13px]">{p.invoice?.customer.name}</Td>
                <Td className="text-[13px]">{p.invoice ? <Link href={`/app/invoices/${p.invoice.id}`} className="text-pine hover:underline">{p.invoice.number}</Link> : "—"}</Td>
                <Td className="text-[13px]">{METHOD_LABEL[p.method]}</Td>
                <Td className="text-[13px] text-muted">{p.reference ?? "—"}</Td>
                <Td className="whitespace-nowrap text-[13px] text-muted">{dt(p.paidAt ?? p.createdAt)}</Td>
                <Td className="tnum text-right font-medium">{money(p.amount, { decimals: true })}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {data && !data.items.length ? <Empty icon={<CreditCard className="size-5" />} title="No payments yet" /> : null}
        {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
      </Panel>
    </div>
  );
}
