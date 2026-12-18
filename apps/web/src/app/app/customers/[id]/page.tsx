"use client";
import { Mail, MapPin, MessageSquarePlus, Pencil, Phone, Plus } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { CategoryTag, InvoiceBadge, QuoteBadge, StatusBadge } from "@/components/app/badges";
import { CustomerDialog } from "@/components/app/pickers";
import { Badge, Button, ButtonLink, Empty, ErrorState, Panel, PanelHeader, Segmented, Select, Skeleton, Table, Td, Textarea, Th } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useCustomerQuery, useLogCommunicationMutation } from "@/lib/endpoints";
import { ago, can, d, dt, fullName, money, num } from "@/lib/format";
import { useSession } from "@/lib/session";

type Tab = "jobs" | "invoices" | "quotes" | "log";

export default function CustomerDetail() {
  const { id } = useParams<{ id: string }>();
  const { role } = useSession();
  const { data: c, isLoading, error, refetch } = useCustomerQuery(id);
  const [tab, setTab] = useState<Tab>("jobs");
  const [edit, setEdit] = useState(false);
  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (isLoading || !c) return <Skeleton className="h-96" />;

  return (
    <div>
      <Link href="/app/customers" className="mb-2 inline-block text-[13px] text-muted hover:text-ink">← Customers</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2"><Badge tone={c.type === "COMMERCIAL" ? "sky" : "neutral"}>{c.type === "COMMERCIAL" ? "Business" : "Home"}</Badge>{c.tags.map((t) => <Badge key={t}>{t}</Badge>)}</div>
          <h1 className="font-wide mt-2 text-[26px] font-semibold">{c.name}</h1>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-ink-3">
            <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 hover:text-pine"><Phone className="size-4 text-muted" />{c.phone}</a>
            {c.email ? <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 hover:text-pine"><Mail className="size-4 text-muted" />{c.email}</a> : null}
            <span className="inline-flex items-center gap-1.5"><MapPin className="size-4 text-muted" />{c.address}, {c.city}</span>
          </div>
        </div>
        <div className="flex gap-2">
          {can.dispatch(role) || can.finance(role) ? <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEdit(true)}>Edit</Button> : null}
          {can.dispatch(role) ? <ButtonLink href={`/app/quotes/new?customerId=${c.id}`} variant="secondary">New quote</ButtonLink> : null}
          {can.dispatch(role) ? <ButtonLink href="/app/work-orders/new" variant="primary" icon={<Plus className="size-4" />}>New job</ButtonLink> : null}
        </div>
      </div>

      <Panel className="mb-6 grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-4 [&>*]:bg-panel">
        {[
          ["Jobs", String(c.stats.jobs)], ["Completed", String(c.stats.completedJobs)],
          ["Lifetime value", money(c.stats.lifetimeValue)], ["Balance due", c.stats.balance > 0 ? money(c.stats.balance) : "Settled"],
        ].map(([l, v]) => <div key={l} className="px-5 py-4"><p className="text-[13px] text-muted">{l}</p><p className={`font-wide tnum mt-1 text-xl font-semibold ${l === "Balance due" && c.stats.balance > 0 ? "text-rust" : ""}`}>{v}</p></div>)}
      </Panel>

      {c.notes ? <Panel className="mb-6 px-5 py-3.5 text-[13.5px]"><span className="font-medium">Site notes: </span><span className="text-ink-3">{c.notes}</span></Panel> : null}

      <Segmented<Tab> className="mb-4" value={tab} onChange={setTab} options={[
        { value: "jobs", label: "Jobs", count: c.workOrders.length }, { value: "invoices", label: "Invoices", count: c.invoices.length },
        { value: "quotes", label: "Quotes", count: c.quotations.length }, { value: "log", label: "Contact log", count: c.communications.length },
      ]} />

      <Panel>
        {tab === "jobs" ? (
          <Table>
            <thead><tr><Th>Job</Th><Th>Service</Th><Th>Technician</Th><Th>Date</Th><Th>Status</Th></tr></thead>
            <tbody>{c.workOrders.map((w) => (
              <tr key={w.id} className="hover:bg-paper/60">
                <Td><Link href={`/app/work-orders/${w.id}`} className="hover:underline"><span className="block text-xs text-muted">{w.number}</span><span className="font-medium">{w.title}</span></Link></Td>
                <Td><CategoryTag category={w.category} /></Td>
                <Td className="text-[13px]">{w.technician ? fullName(w.technician.user) : "—"}</Td>
                <Td className="text-[13px] text-muted">{d(w.completedAt ?? w.scheduledStart ?? w.createdAt)}</Td>
                <Td><StatusBadge status={w.status} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        ) : null}
        {tab === "invoices" ? (
          <Table>
            <thead><tr><Th>Invoice</Th><Th>Issued</Th><Th>Due</Th><Th className="text-right">Total</Th><Th className="text-right">Balance</Th><Th>Status</Th></tr></thead>
            <tbody>{c.invoices.map((i) => (
              <tr key={i.id} className="hover:bg-paper/60">
                <Td><Link href={`/app/invoices/${i.id}`} className="font-medium hover:underline">{i.number}</Link></Td>
                <Td className="text-[13px] text-muted">{d(i.issueDate)}</Td><Td className="text-[13px] text-muted">{d(i.dueDate)}</Td>
                <Td className="tnum text-right">{money(i.total)}</Td><Td className="tnum text-right">{money(num(i.total) - num(i.amountPaid))}</Td>
                <Td><InvoiceBadge status={i.status} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        ) : null}
        {tab === "quotes" ? (
          <Table>
            <thead><tr><Th>Quote</Th><Th>Title</Th><Th>Date</Th><Th className="text-right">Total</Th><Th>Status</Th></tr></thead>
            <tbody>{c.quotations.map((q) => (
              <tr key={q.id} className="hover:bg-paper/60">
                <Td><Link href={`/app/quotes/${q.id}`} className="font-medium hover:underline">{q.number}</Link></Td>
                <Td>{q.title}</Td><Td className="text-[13px] text-muted">{d(q.issueDate)}</Td><Td className="tnum text-right">{money(q.total)}</Td><Td><QuoteBadge status={q.status} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        ) : null}
        {tab === "log" ? <CommLog id={c.id} items={c.communications} /> : null}
        {(tab === "jobs" && !c.workOrders.length) || (tab === "invoices" && !c.invoices.length) || (tab === "quotes" && !c.quotations.length) ? <Empty title="Nothing here yet" /> : null}
      </Panel>
      <CustomerDialog open={edit} onClose={() => setEdit(false)} customer={c} />
    </div>
  );
}

function CommLog({ id, items }: { id: string; items: { id: string; channel: string; summary: string; createdAt: string; author: { firstName: string; lastName: string } | null }[] }) {
  const [channel, setChannel] = useState("CALL");
  const [summary, setSummary] = useState("");
  const [log, { isLoading }] = useLogCommunicationMutation();
  return (
    <div>
      <form className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row" onSubmit={async (e) => {
        e.preventDefault(); if (!summary.trim()) return;
        try { await log({ id, channel, summary: summary.trim() }).unwrap(); setSummary(""); toast.success("Logged"); } catch (er) { toast.error(errorMessage(er)); }
      }}>
        <Select value={channel} onChange={(e) => setChannel(e.target.value)} className="sm:w-36" aria-label="Channel">
          <option value="CALL">Call</option><option value="WHATSAPP">WhatsApp</option><option value="SMS">SMS</option><option value="EMAIL">Email</option><option value="VISIT">Visit</option><option value="NOTE">Note</option>
        </Select>
        <Textarea rows={1} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="What was discussed?" className="flex-1" aria-label="Summary" />
        <Button loading={isLoading} icon={<MessageSquarePlus className="size-4" />}>Log</Button>
      </form>
      <ul className="divide-y divide-line">
        {items.map((m) => (
          <li key={m.id} className="px-5 py-3">
            <p className="text-[13px]"><Badge className="mr-2">{m.channel.toLowerCase()}</Badge><span className="text-muted">{m.author ? `${m.author.firstName} ${m.author.lastName}` : ""} · {ago(m.createdAt)}</span></p>
            <p className="mt-1 text-[14px]">{m.summary}</p>
          </li>
        ))}
        {!items.length ? <li className="px-5 py-8 text-center text-sm text-muted">No calls or messages logged yet.</li> : null}
      </ul>
      <p className="sr-only">{dt(new Date())}</p>
    </div>
  );
}
