"use client";
import { Building2, Home, Plus, Search, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CustomerDialog } from "@/components/app/pickers";
import { Badge, Button, Empty, ErrorState, Input, PageHeader, Pagination, Panel, Segmented, Skeleton, Table, Td, Th } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useCustomersQuery } from "@/lib/endpoints";
import { ago, can, money } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function Customers() {
  const router = useRouter();
  const { role } = useSession();
  const [type, setType] = useState<"" | "RESIDENTIAL" | "COMMERCIAL">("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(search), 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => setPage(1), [q, type]);
  const { data, isLoading, error, refetch } = useCustomersQuery({ search: q, type, page, pageSize: 25 });

  return (
    <div>
      <PageHeader title="Customers" description={data ? `${data.total} customers` : undefined} actions={can.dispatch(role) || can.finance(role) ? <Button onClick={() => setAdding(true)} icon={<Plus className="size-4" />}>Add customer</Button> : null} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented value={type} onChange={setType} options={[{ value: "", label: "All" }, { value: "RESIDENTIAL", label: "Homes" }, { value: "COMMERCIAL", label: "Businesses" }]} />
        <div className="relative ml-auto w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, phone, email or address" className="pl-9" aria-label="Search customers" />
        </div>
      </div>
      {error ? <ErrorState message={errorMessage(error)} onRetry={refetch} /> : (
        <Panel>
          <Table>
            <thead><tr><Th>Customer</Th><Th>Phone</Th><Th>Address</Th><Th className="text-right">Jobs</Th><Th className="text-right">Lifetime value</Th><Th className="text-right">Balance</Th><Th>Last job</Th></tr></thead>
            <tbody>
              {isLoading ? Array.from({ length: 8 }, (_, i) => <tr key={i}><Td colSpan={7}><Skeleton className="h-5" /></Td></tr>) : null}
              {data?.items.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-paper/60" onClick={() => router.push(`/app/customers/${c.id}`)}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-paper text-muted">{c.type === "COMMERCIAL" ? <Building2 className="size-4" /> : <Home className="size-4" />}</span>
                      <div className="min-w-0">
                        <p className="truncate font-medium">{c.name}</p>
                        <div className="flex gap-1">{c.tags.slice(0, 2).map((t) => <Badge key={t} className="text-[10.5px]">{t}</Badge>)}</div>
                      </div>
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-[13px]">{c.phone}</Td>
                  <Td className="max-w-[220px] truncate text-[13px] text-muted">{c.address}</Td>
                  <Td className="tnum text-right">{c.jobCount}</Td>
                  <Td className="tnum text-right">{money(c.lifetimeValue)}</Td>
                  <Td className={`tnum text-right ${(c.balance ?? 0) > 0 ? "font-medium text-rust" : "text-muted"}`}>{(c.balance ?? 0) > 0 ? money(c.balance) : "—"}</Td>
                  <Td className="whitespace-nowrap text-[13px] text-muted">{c.lastJobAt ? ago(c.lastJobAt) : "Never"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {data && data.items.length === 0 ? <Empty icon={<Users className="size-5" />} title="No customers found" action={<Button size="sm" onClick={() => setAdding(true)}>Add customer</Button>} /> : null}
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
        </Panel>
      )}
      <CustomerDialog open={adding} onClose={() => setAdding(false)} onCreated={(c) => { setAdding(false); router.push(`/app/customers/${c.id}`); }} />
    </div>
  );
}
