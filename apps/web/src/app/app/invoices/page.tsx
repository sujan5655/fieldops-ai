"use client";
import { Receipt, Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { InvoiceBadge } from "@/components/app/badges";
import { Empty, ErrorState, Input, PageHeader, Pagination, Panel, Segmented, Skeleton, Table, Td, Th } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useInvoicesQuery } from "@/lib/endpoints";
import { compactMoney, d, money, num } from "@/lib/format";

export default function Invoices() {
  const router = useRouter();
  const params = useSearchParams();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => setQ(search), 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => setPage(1), [q, status]);
  const { data, isLoading, error, refetch } = useInvoicesQuery({ status, search: q, page, pageSize: 25 });
  const c = data?.statusCounts ?? {};
  const due = ["ISSUED", "PARTIALLY_PAID", "OVERDUE"].reduce((s, k) => s + (c[k]?.due ?? 0), 0);

  return (
    <div>
      <PageHeader title="Invoices" description={data ? `${compactMoney(due)} outstanding · ${compactMoney(c.OVERDUE?.due ?? 0)} overdue` : undefined} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={status} onChange={setStatus} options={[
          { value: "", label: "All" }, { value: "DRAFT", label: "Draft", count: c.DRAFT?.count ?? 0 }, { value: "OPEN", label: "Unpaid", count: (c.ISSUED?.count ?? 0) + (c.PARTIALLY_PAID?.count ?? 0) + (c.OVERDUE?.count ?? 0) },
          { value: "OVERDUE", label: "Overdue", count: c.OVERDUE?.count ?? 0 }, { value: "PAID", label: "Paid", count: c.PAID?.count ?? 0 },
        ]} />
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Invoice number or customer" className="pl-9" aria-label="Search invoices" />
        </div>
      </div>
      {error ? <ErrorState message={errorMessage(error)} onRetry={refetch} /> : (
        <Panel>
          <Table>
            <thead><tr><Th>Invoice</Th><Th>Customer</Th><Th>Job</Th><Th>Issued</Th><Th>Due</Th><Th className="text-right">Total</Th><Th className="text-right">Balance</Th><Th>Status</Th></tr></thead>
            <tbody>
              {isLoading ? Array.from({ length: 8 }, (_, i) => <tr key={i}><Td colSpan={8}><Skeleton className="h-5" /></Td></tr>) : null}
              {data?.items.map((i) => {
                const bal = num(i.total) - num(i.amountPaid);
                return (
                  <tr key={i.id} className="cursor-pointer hover:bg-paper/60" onClick={() => router.push(`/app/invoices/${i.id}`)}>
                    <Td className="font-medium">{i.number}</Td>
                    <Td className="text-[13px]">{i.customer.name}</Td>
                    <Td className="text-[13px] text-muted">{i.workOrder?.number ?? "—"}</Td>
                    <Td className="text-[13px] text-muted">{d(i.issueDate)}</Td>
                    <Td className={`text-[13px] ${i.status === "OVERDUE" ? "font-medium text-rust" : "text-muted"}`}>{d(i.dueDate)}</Td>
                    <Td className="tnum text-right">{money(i.total)}</Td>
                    <Td className={`tnum text-right ${bal > 0 && i.status !== "VOID" ? "font-medium" : "text-faint"}`}>{i.status === "VOID" ? "—" : money(bal)}</Td>
                    <Td><InvoiceBadge status={i.status} /></Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {data && !data.items.length ? <Empty icon={<Receipt className="size-5" />} title="No invoices here">Invoices are created from completed jobs or approved quotations.</Empty> : null}
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
        </Panel>
      )}
    </div>
  );
}
