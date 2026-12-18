"use client";
import { ArrowRight, Check, CircleHelp, ShieldAlert, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AiMark, CategoryTag, PriorityMark, RequestBadge, StatusBadge } from "@/components/app/badges";
import { Button, ButtonLink, ErrorState, Field, Input, Panel, PanelHeader, Select, Skeleton } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAnalyzeRequestMutation, useConvertRequestMutation, useRequestQuery, useTechniciansQuery, useUpdateRequestMutation } from "@/lib/endpoints";
import { ago, CATEGORIES, CATEGORY_LABEL, d, dt, fullName, SOURCE_LABEL } from "@/lib/format";
import type { Category, Priority } from "@/lib/types";

export default function RequestDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: r, isLoading, error, refetch } = useRequestQuery(id, { pollingInterval: 8000 });
  const [analyze, { isLoading: analyzing }] = useAnalyzeRequestMutation();
  const [update] = useUpdateRequestMutation();
  const [convert, { isLoading: converting }] = useConvertRequestMutation();
  const { data: techs } = useTechniciansQuery();
  const [form, setForm] = useState({ category: "GENERAL" as Category, priority: "MEDIUM" as Priority, scheduledStart: "", technicianId: "" });

  useEffect(() => {
    if (r) setForm((f) => ({ ...f, category: r.category ?? r.aiAnalysis?.category ?? "GENERAL", priority: r.priority }));
  }, [r]);

  useEffect(() => { if (r?.status === "NEW") void update({ id: r.id, status: "REVIEWED" }); }, [r?.id, r?.status, update]);

  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (isLoading || !r) return <Skeleton className="h-96" />;
  const a = r.aiAnalysis;
  const closed = r.status === "CONVERTED" || r.status === "REJECTED";

  return (
    <div>
      <Link href="/app/requests" className="mb-2 inline-block text-[13px] text-muted hover:text-ink">← Service requests</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted"><span className="font-medium text-ink-3">{r.number}</span><RequestBadge status={r.status} /><span>{SOURCE_LABEL[r.source]} · {ago(r.createdAt)}</span></div>
          <h1 className="font-wide mt-2 text-[26px] font-semibold leading-tight">{r.title}</h1>
        </div>
        {r.workOrder ? <ButtonLink href={`/app/work-orders/${r.workOrder.id}`} variant="primary">Open {r.workOrder.number}</ButtonLink> : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Panel>
            <PanelHeader title="What the customer said" />
            <div className="space-y-4 p-5">
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{r.description}</p>
              {r.attachments.length ? <div className="flex flex-wrap gap-2">{r.attachments.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Attached by customer" className="size-28 rounded-lg border border-line object-cover" /></a>)}</div> : null}
              <dl className="grid gap-3 border-t border-line pt-4 text-[13.5px] sm:grid-cols-2">
                <div><dt className="text-muted">Contact</dt><dd className="font-medium">{r.contactName}</dd></div>
                <div><dt className="text-muted">Phone</dt><dd className="font-medium"><a href={`tel:${r.contactPhone.replace(/\s/g, "")}`} className="hover:text-pine">{r.contactPhone}</a></dd></div>
                <div><dt className="text-muted">Address</dt><dd className="font-medium">{r.address}</dd></div>
                <div><dt className="text-muted">Preferred date</dt><dd className="font-medium">{r.preferredDate ? d(r.preferredDate) : "Any time"}</dd></div>
              </dl>
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <header className="flex items-center justify-between gap-3 border-b border-line bg-amber-soft/50 px-5 py-3.5">
              <div className="flex items-center gap-2"><Sparkles className="size-4 text-amber-deep" /><h2 className="text-[15px] font-semibold">AI triage</h2>{a ? <AiMark source={a.source} /> : null}</div>
              <Button size="sm" variant="ghost" loading={analyzing} onClick={() => analyze(r.id).unwrap().then(() => toast.success("Re-analyzed")).catch((e) => toast.error(errorMessage(e)))}>Re-run</Button>
            </header>
            {a ? (
              <div className="grid gap-5 p-5 md:grid-cols-2">
                <div className="md:col-span-2">
                  <p className="text-[15px] font-medium leading-snug">{a.summary}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-[13px]">
                    <CategoryTag category={a.category} /><PriorityMark priority={a.priority} />
                    <span className="text-muted">~{a.estimatedHours} h on site</span>
                    <span className="text-muted">{Math.round(a.confidence * 100)}% confident</span>
                  </div>
                </div>
                {a.safetyNotes.length ? (
                  <div className="flex gap-2.5 rounded-lg bg-rust-soft p-3 text-[13px] text-rust md:col-span-2"><ShieldAlert className="size-4 shrink-0" /><p>{a.safetyNotes.join(" ")}</p></div>
                ) : null}
                <div>
                  <p className="mb-2 text-[13px] font-medium text-ink-3">Suggested checklist</p>
                  <ol className="list-decimal space-y-1 pl-5 text-[13px] text-ink-3">{a.checklist.map((c) => <li key={c}>{c}</li>)}</ol>
                </div>
                <div>
                  <p className="mb-2 text-[13px] font-medium text-ink-3">Ask the customer</p>
                  <ul className="space-y-1.5 text-[13px] text-ink-3">{a.questionsForCustomer.map((q) => <li key={q} className="flex gap-2"><CircleHelp className="mt-0.5 size-3.5 shrink-0 text-muted" />{q}</li>)}</ul>
                  {a.signals.length ? <p className="mt-3 text-xs text-muted">Signals: {a.signals.join(", ")}</p> : null}
                </div>
              </div>
            ) : <p className="p-5 text-sm text-muted">Analyzing… this usually takes a few seconds.</p>}
          </Panel>
        </div>

        <aside className="space-y-6">
          {!closed ? (
            <Panel>
              <PanelHeader title="Create a job" description="Pre-filled from the triage. Adjust anything before creating." />
              <form className="space-y-4 p-5" onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const wo = await convert({
                    id: r.id, category: form.category, priority: form.priority,
                    scheduledStart: form.scheduledStart ? new Date(form.scheduledStart).toISOString() : null,
                    technicianId: form.technicianId || null,
                  }).unwrap();
                  toast.success(`${wo.number} created`);
                  router.push(`/app/work-orders/${wo.id}`);
                } catch (er) { toast.error(errorMessage(er)); }
              }}>
                <Field label="Service" htmlFor="cat"><Select id="cat" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as Category }))}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select></Field>
                <Field label="Priority" htmlFor="pri"><Select id="pri" value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as Priority }))}><option value="LOW">Low</option><option value="MEDIUM">Normal</option><option value="HIGH">High</option><option value="URGENT">Urgent</option></Select></Field>
                <Field label="Visit time (optional)" htmlFor="when"><Input id="when" type="datetime-local" value={form.scheduledStart} onChange={(e) => setForm((f) => ({ ...f, scheduledStart: e.target.value }))} /></Field>
                <Field label="Technician (optional)" htmlFor="tech" hint="Leave empty to use smart assignment on the job.">
                  <Select id="tech" value={form.technicianId} onChange={(e) => setForm((f) => ({ ...f, technicianId: e.target.value }))}>
                    <option value="">Assign later</option>
                    {techs?.map((t) => <option key={t.membershipId} value={t.membershipId}>{fullName(t.user)}{t.profile?.skills.includes(form.category) ? " · skilled" : ""}</option>)}
                  </Select>
                </Field>
                <p className="text-xs text-muted">{r.customer ? `Linked to existing customer ${r.customer.name}.` : "A new customer record will be created from the contact details."}</p>
                <Button type="submit" className="w-full" loading={converting} icon={<Check className="size-4" />}>Create job</Button>
                <Button type="button" variant="ghost" className="w-full" icon={<X className="size-4" />} onClick={() => { if (confirm("Decline this request?")) void update({ id: r.id, status: "REJECTED" }).unwrap().then(() => toast.success("Request declined")); }}>Decline request</Button>
              </form>
            </Panel>
          ) : null}

          {r.customer ? (
            <Panel>
              <PanelHeader title="Customer history" action={<Link href={`/app/customers/${r.customer.id}`} className="text-[13px] font-medium text-pine hover:underline">Profile</Link>} />
              <ul className="divide-y divide-line">
                {r.customer.workOrders?.length ? r.customer.workOrders.map((w) => (
                  <li key={w.id}><Link href={`/app/work-orders/${w.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-[13px] hover:bg-paper/60"><span className="min-w-0"><span className="block truncate font-medium">{w.title}</span><span className="text-muted">{w.number} · {dt(w.createdAt)}</span></span><StatusBadge status={w.status} /></Link></li>
                )) : <li className="px-5 py-4 text-sm text-muted">First request from this customer.</li>}
              </ul>
            </Panel>
          ) : null}
          {r.workOrder ? <Panel className="p-5 text-sm"><Link href={`/app/work-orders/${r.workOrder.id}`} className="flex items-center justify-between font-medium text-pine">Converted to {r.workOrder.number}<ArrowRight className="size-4" /></Link></Panel> : null}
        </aside>
      </div>
    </div>
  );
}
