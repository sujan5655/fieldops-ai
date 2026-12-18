"use client";
import { ClipboardList, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CategoryTag, PriorityMark, StatusBadge } from "@/components/app/badges";
import { Avatar, ButtonLink, Empty, ErrorState, Input, PageHeader, Pagination, Panel, Segmented, Select, Skeleton, Table, Td, Th } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useWorkOrdersQuery } from "@/lib/endpoints";
import { CATEGORIES, CATEGORY_LABEL, can, fullName, relDay } from "@/lib/format";
import { useSession } from "@/lib/session";

type Tab = "open" | "unassigned" | "SCHEDULED" | "IN_PROGRESS" | "COMPLETED,APPROVED" | "all";

export default function WorkOrders() {
  const params = useSearchParams();
  const router = useRouter();
  const { role } = useSession();
  const [tab, setTab] = useState<Tab>(params.get("unassigned") ? "unassigned" : (params.get("status") as Tab) ?? (params.get("search") ? "all" : "open"));
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [debounced, setDebounced] = useState(search);
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => setDebounced(search), 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => { setSearch(params.get("search") ?? ""); }, [params]);
  useEffect(() => setPage(1), [tab, debounced, category, priority]);

  const { data, isLoading, isFetching, error, refetch } = useWorkOrdersQuery({
    open: tab === "open" ? 1 : undefined,
    unassigned: tab === "unassigned" ? 1 : undefined,
    status: !["open", "unassigned", "all"].includes(tab) ? tab : undefined,
    search: debounced, category, priority, page, pageSize: 25, sort: tab === "open" || tab === "SCHEDULED" ? "schedule" : undefined,
  });
  const c = data?.statusCounts ?? {};
  const openCount = ["PENDING", "SCHEDULED", "DISPATCHED", "IN_PROGRESS", "ON_HOLD"].reduce((s, k) => s + (c[k] ?? 0), 0);
  const isTech = role === "TECHNICIAN";

  return (
    <div>
      <PageHeader
        title={isTech ? "My jobs" : "Work orders"}
        description={isTech ? "Jobs assigned to you." : "Every job from request to sign-off."}
        actions={can.dispatch(role) ? <ButtonLink href="/app/work-orders/new" variant="primary" icon={<Plus className="size-4" />}>New job</ButtonLink> : null}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented<Tab> value={tab} onChange={setTab} options={[
          { value: "open", label: "Open", count: openCount },
          ...(isTech ? [] : [{ value: "unassigned" as Tab, label: "Unassigned" }]),
          { value: "SCHEDULED", label: "Scheduled", count: c.SCHEDULED ?? 0 },
          { value: "IN_PROGRESS", label: "In progress", count: c.IN_PROGRESS ?? 0 },
          { value: "COMPLETED,APPROVED", label: "Done", count: (c.COMPLETED ?? 0) + (c.APPROVED ?? 0) },
          { value: "all", label: "All" },
        ]} />
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value) router.replace("/app/work-orders"); }} placeholder="Number, customer, address" className="pl-9" aria-label="Search" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-36" aria-label="Service">
          <option value="">All services</option>
          {CATEGORIES.map((x) => <option key={x} value={x}>{CATEGORY_LABEL[x]}</option>)}
        </Select>
        <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-36" aria-label="Priority">
          <option value="">Any priority</option>
          <option value="URGENT">Urgent</option><option value="HIGH">High</option><option value="MEDIUM">Normal</option><option value="LOW">Low</option>
        </Select>
      </div>

      {error ? <ErrorState message={errorMessage(error)} onRetry={refetch} /> : (
        <Panel className={isFetching && !isLoading ? "opacity-70 transition-opacity" : undefined}>
          <Table>
            <thead>
              <tr><Th>Job</Th><Th>Customer</Th><Th>Service</Th><Th>Priority</Th><Th>Scheduled</Th><Th>Technician</Th><Th>Status</Th></tr>
            </thead>
            <tbody>
              {isLoading ? Array.from({ length: 8 }, (_, i) => <tr key={i}><Td colSpan={7}><Skeleton className="h-5" /></Td></tr>) : null}
              {data?.items.map((w) => (
                <tr key={w.id} className="group cursor-pointer hover:bg-paper/60" onClick={() => router.push(`/app/work-orders/${w.id}`)}>
                  <Td>
                    <Link href={`/app/work-orders/${w.id}`} className="block" onClick={(e) => e.stopPropagation()}>
                      <span className="block text-xs text-muted">{w.number}</span>
                      <span className="block max-w-[260px] truncate font-medium group-hover:underline">{w.title}</span>
                    </Link>
                  </Td>
                  <Td><span className="block max-w-[200px] truncate">{w.customer.name}</span><span className="block max-w-[200px] truncate text-xs text-muted">{w.address}</span></Td>
                  <Td><CategoryTag category={w.category} /></Td>
                  <Td><PriorityMark priority={w.priority} /></Td>
                  <Td className="whitespace-nowrap text-[13px]">{w.scheduledStart ? relDay(w.scheduledStart) : <span className="text-faint">Not scheduled</span>}</Td>
                  <Td>{w.technician ? <span className="flex items-center gap-2 whitespace-nowrap"><Avatar name={fullName(w.technician.user)} color={w.technician.technicianProfile?.color} size={24} />{w.technician.user.firstName}</span> : <span className="text-[13px] text-faint">Unassigned</span>}</Td>
                  <Td><StatusBadge status={w.status} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {data && data.items.length === 0 ? <Empty icon={<ClipboardList className="size-5" />} title="No jobs here">Try another filter, or create a job from a service request.</Empty> : null}
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
        </Panel>
      )}
    </div>
  );
}
