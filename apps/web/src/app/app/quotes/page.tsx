"use client";
import { FileText, Plus, Search, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { QuoteBadge } from "@/components/app/badges";
import { ButtonLink, Empty, ErrorState, Input, PageHeader, Pagination, Panel, Segmented, Skeleton, Table, Td, Th } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useQuotesQuery } from "@/lib/endpoints";
import { compactMoney, d, money } from "@/lib/format";

export default function Quotes() {
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => setQ(search), 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => setPage(1), [q, status]);
  const { data, isLoading, error, refetch } = useQuotesQuery({ status, search: q, page, pageSize: 25 });
  const c = data?.statusCounts ?? {};
  const pipeline = (c.SENT?.total ?? 0);
  const won = (c.APPROVED?.count ?? 0) + (c.CONVERTED?.count ?? 0);
  const decided = won + (c.REJECTED?.count ?? 0);

  return (
    <div>
      <PageHeader title="Quotations" description={data ? `${compactMoney(pipeline)} awaiting customer decision · ${decided ? Math.round((won / decided) * 100) : 0}% win rate` : undefined} actions={<ButtonLink href="/app/quotes/new" variant="primary" icon={<Plus className="size-4" />}>New quote</ButtonLink>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={status} onChange={setStatus} options={[
          { value: "", label: "All" }, { value: "DRAFT", label: "Draft", count: c.DRAFT?.count ?? 0 }, { value: "SENT", label: "Sent", count: c.SENT?.count ?? 0 },
          { value: "APPROVED", label: "Approved", count: c.APPROVED?.count ?? 0 }, { value: "CONVERTED", label: "Invoiced", count: c.CONVERTED?.count ?? 0 }, { value: "REJECTED", label: "Declined", count: c.REJECTED?.count ?? 0 },
        ]} />
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Number, title or customer" className="pl-9" aria-label="Search quotes" />
        </div>
      </div>
      {error ? <ErrorState message={errorMessage(error)} onRetry={refetch} /> : (
        <Panel>
          <Table>
            <thead><tr><Th>Quote</Th><Th>Customer</Th><Th>Issued</Th><Th>Valid until</Th><Th className="text-right">Total</Th><Th>Status</Th></tr></thead>
            <tbody>
              {isLoading ? Array.from({ length: 6 }, (_, i) => <tr key={i}><Td colSpan={6}><Skeleton className="h-5" /></Td></tr>) : null}
              {data?.items.map((x) => (
                <tr key={x.id} className="cursor-pointer hover:bg-paper/60" onClick={() => router.push(`/app/quotes/${x.id}`)}>
                  <Td><span className="block text-xs text-muted">{x.number}</span><span className="flex items-center gap-1.5 font-medium">{x.title}{x.aiGenerated ? <Sparkles className="size-3.5 text-amber-deep" aria-label="AI-assisted" /> : null}</span></Td>
                  <Td className="text-[13px]">{x.customer.name}</Td>
                  <Td className="text-[13px] text-muted">{d(x.issueDate)}</Td>
                  <Td className="text-[13px] text-muted">{d(x.validUntil)}</Td>
                  <Td className="tnum text-right font-medium">{money(x.total)}</Td>
                  <Td><QuoteBadge status={x.status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {data && !data.items.length ? <Empty icon={<FileText className="size-5" />} title="No quotations" action={<ButtonLink href="/app/quotes/new" variant="primary">Create a quote</ButtonLink>}>Quote bigger jobs before you start, and convert approved quotes straight into invoices.</Empty> : null}
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
        </Panel>
      )}
    </div>
  );
}
