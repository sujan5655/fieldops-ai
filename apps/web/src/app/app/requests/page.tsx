"use client";
import { Globe, Inbox, Mail, MessageCircle, Phone, Plus, Search, Sparkles, Store } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CategoryTag, PriorityMark, RequestBadge } from "@/components/app/badges";
import { CustomerPicker } from "@/components/app/pickers";
import { Button, Empty, ErrorState, Field, Input, Modal, PageHeader, Pagination, Panel, Segmented, Select, Skeleton, Textarea, cn } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useCreateRequestMutation, useRequestsQuery, useSettingsQuery } from "@/lib/endpoints";
import { ago, SOURCE_LABEL } from "@/lib/format";
import type { Customer, ServiceRequest } from "@/lib/types";

const SOURCE_ICON = { PORTAL: Globe, PHONE: Phone, WHATSAPP: MessageCircle, EMAIL: Mail, WALK_IN: Store } as const;

type Tab = "NEW" | "REVIEWED" | "CONVERTED" | "REJECTED" | "";

export default function Requests() {
  const [tab, setTab] = useState<Tab>("NEW");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [logOpen, setLogOpen] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(search), 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => setPage(1), [tab, q]);
  const { data, isLoading, error, refetch } = useRequestsQuery({ status: tab, search: q, page, pageSize: 20 }, { pollingInterval: 30000 });
  const { data: settings } = useSettingsQuery();
  const c = data?.statusCounts ?? {};
  const portal = settings ? `${typeof window !== "undefined" ? window.location.origin : ""}/request/${settings.slug}` : "";

  return (
    <div>
      <PageHeader
        title="Service requests"
        description="New requests are triaged by AI as they arrive. Review, then turn them into jobs."
        actions={<>
          {portal ? <Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(portal); toast.success("Request form link copied"); }} icon={<Globe className="size-4" />}>Copy request form link</Button> : null}
          <Button onClick={() => setLogOpen(true)} icon={<Plus className="size-4" />}>Log a call</Button>
        </>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented<Tab> value={tab} onChange={setTab} options={[
          { value: "NEW", label: "New", count: c.NEW ?? 0 },
          { value: "REVIEWED", label: "Reviewed", count: c.REVIEWED ?? 0 },
          { value: "CONVERTED", label: "Job created", count: c.CONVERTED ?? 0 },
          { value: "REJECTED", label: "Declined", count: c.REJECTED ?? 0 },
          { value: "", label: "All" },
        ]} />
        <div className="relative ml-auto w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, phone or request number" className="pl-9" aria-label="Search requests" />
        </div>
      </div>
      {error ? <ErrorState message={errorMessage(error)} onRetry={refetch} /> : (
        <Panel>
          <ul className="divide-y divide-line">
            {isLoading ? Array.from({ length: 5 }, (_, i) => <li key={i} className="p-5"><Skeleton className="h-12" /></li>) : null}
            {data?.items.map((r) => <RequestRow key={r.id} r={r} />)}
          </ul>
          {data && data.items.length === 0 ? <Empty icon={<Inbox className="size-5" />} title={tab === "NEW" ? "Inbox zero" : "Nothing here"}>{tab === "NEW" ? "New requests from your web form, calls and WhatsApp will appear here." : "Try another tab."}</Empty> : null}
          {data ? <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /> : null}
        </Panel>
      )}
      <LogCallDialog open={logOpen} onClose={() => setLogOpen(false)} />
    </div>
  );
}

function RequestRow({ r }: { r: ServiceRequest }) {
  const Icon = SOURCE_ICON[r.source];
  const a = r.aiAnalysis;
  return (
    <li>
      <Link href={`/app/requests/${r.id}`} className={cn("flex gap-4 px-5 py-4 hover:bg-paper/60", r.status === "NEW" && "bg-amber-soft/20")}>
        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-paper text-ink-3" title={SOURCE_LABEL[r.source]}><Icon className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{r.title}</span>
            <PriorityMark priority={r.priority} />
            {r.category ? <CategoryTag category={r.category} /> : null}
          </div>
          <p className="mt-0.5 line-clamp-1 text-[13px] text-muted">{r.contactName} · {r.contactPhone} · {r.address}</p>
          {a ? <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-ink-3"><Sparkles className="mt-0.5 size-3.5 shrink-0 text-amber-deep" /><span className="line-clamp-1">{a.summary}</span></p> : null}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <RequestBadge status={r.status} />
          <span className="text-xs text-muted">{r.number} · {ago(r.createdAt)}</span>
        </div>
      </Link>
    </li>
  );
}

function LogCallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState({ contactName: "", contactPhone: "", address: "", title: "", description: "", source: "PHONE" });
  const [create, { isLoading }] = useCreateRequestMutation();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Modal open={open} onClose={onClose} width={600} title="Log a request" description="For phone calls, WhatsApp messages and walk-ins." footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button form="log-call" type="submit" loading={isLoading}>Save request</Button>
    </>}>
      <form id="log-call" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        try {
          const r = await create({ ...form, customerId: customer?.id ?? null }).unwrap();
          toast.success(`${r.number} logged — AI is triaging it`);
          onClose();
        } catch (er) { toast.error(errorMessage(er)); }
      }}>
        <Field label="Existing customer (optional)" className="sm:col-span-2">
          <CustomerPicker value={customer} onChange={(c) => { setCustomer(c); if (c) setForm((f) => ({ ...f, contactName: c.name, contactPhone: c.phone, address: c.address })); }} />
        </Field>
        <Field label="Contact name" htmlFor="cn"><Input id="cn" value={form.contactName} onChange={set("contactName")} required /></Field>
        <Field label="Phone" htmlFor="cp"><Input id="cp" value={form.contactPhone} onChange={set("contactPhone")} required /></Field>
        <Field label="Address" htmlFor="ca"><Input id="ca" value={form.address} onChange={set("address")} required /></Field>
        <Field label="Came in via" htmlFor="cs"><Select id="cs" value={form.source} onChange={set("source")}><option value="PHONE">Phone</option><option value="WHATSAPP">WhatsApp</option><option value="EMAIL">Email</option><option value="WALK_IN">Walk-in</option></Select></Field>
        <Field label="Problem" htmlFor="ct" className="sm:col-span-2"><Input id="ct" value={form.title} onChange={set("title")} placeholder="Short summary" required /></Field>
        <Field label="Details" htmlFor="cd" className="sm:col-span-2"><Textarea id="cd" rows={4} value={form.description} onChange={set("description")} required minLength={5} /></Field>
      </form>
    </Modal>
  );
}
