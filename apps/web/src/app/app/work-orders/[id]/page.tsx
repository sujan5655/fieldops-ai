"use client";
import {
  Camera, Check, Clock, ExternalLink, FileText, ImagePlus, MapPin, Package, Pause, Phone, Play, Plus, Receipt, Sparkles, Square,
  Star, Trash2, Truck, UserRound, X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AiMark, CategoryTag, PriorityMark, StatusBadge } from "@/components/app/badges";
import { AssignDialog } from "@/components/app/pickers";
import { Avatar, Badge, Button, ButtonLink, Checkbox, Empty, ErrorState, Field, Input, Modal, Panel, PanelHeader, Select, Skeleton, Textarea, cn } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import {
  useAddChecklistMutation, useAddMaterialMutation, useAddNoteMutation, useAiInstructionsMutation, useAiSummaryMutation, useDeletePhotoMutation,
  useInventoryQuery, useInvoiceFromJobMutation, useLogTimeMutation, useRemoveMaterialMutation, useSetStatusMutation, useStartTimerMutation,
  useStopTimerMutation, useToggleChecklistMutation, useUploadPhotosMutation, useWorkOrderQuery,
} from "@/lib/endpoints";
import { ago, can, dt, fullName, minutes as fmtMinutes, money, num, relDay, time } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { WOStatus, WorkOrderDetail } from "@/lib/types";

const STEPS: { key: WOStatus[]; label: string }[] = [
  { key: ["PENDING"], label: "Logged" },
  { key: ["SCHEDULED", "DISPATCHED"], label: "Scheduled" },
  { key: ["IN_PROGRESS", "ON_HOLD"], label: "On site" },
  { key: ["COMPLETED"], label: "Completed" },
  { key: ["APPROVED"], label: "Approved" },
];

export default function WorkOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data: wo, isLoading, error, refetch } = useWorkOrderQuery(id, { pollingInterval: 30000 });
  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (isLoading || !wo) return <div className="space-y-4"><Skeleton className="h-10 w-80" /><Skeleton className="h-24" /><Skeleton className="h-96" /></div>;
  return <Detail wo={wo} />;
}

function Detail({ wo }: { wo: WorkOrderDetail }) {
  const { role } = useSession();
  const [assignOpen, setAssignOpen] = useState(false);
  const stepIndex = wo.status === "CANCELLED" ? -1 : STEPS.findIndex((s) => s.key.includes(wo.status));

  return (
    <div>
      <Link href="/app/work-orders" className="mb-2 inline-block text-[13px] text-muted hover:text-ink">← Work orders</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
            <span className="tnum font-medium text-ink-3">{wo.number}</span>
            <StatusBadge status={wo.status} />
            <PriorityMark priority={wo.priority} />
            <CategoryTag category={wo.category} />
          </div>
          <h1 className="font-wide mt-2 text-[26px] font-semibold leading-tight">{wo.title}</h1>
          <p className="mt-1 text-sm text-muted">{wo.customer.name} · {wo.address}</p>
        </div>
        <Actions wo={wo} onAssign={() => setAssignOpen(true)} />
      </div>

      {/* Progress */}
      <Panel className="mb-6 px-5 py-4">
        {wo.status === "CANCELLED" ? <p className="text-sm text-muted">This job was cancelled.</p> : (
          <ol className="grid grid-cols-5 gap-2">
            {STEPS.map((s, i) => (
              <li key={s.label} className="min-w-0">
                <div className={cn("h-1.5 rounded-full", i < stepIndex ? "bg-pine" : i === stepIndex ? (wo.status === "IN_PROGRESS" ? "bg-amber" : wo.status === "ON_HOLD" ? "bg-rust" : "bg-pine") : "bg-ink/[0.07]")} />
                <p className={cn("mt-2 truncate text-[12px]", i <= stepIndex ? "font-medium text-ink" : "text-faint")}>{s.label}</p>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <ProblemPanel wo={wo} />
          <BriefPanel wo={wo} />
          <ChecklistPanel wo={wo} />
          <PhotosPanel wo={wo} />
          <MaterialsPanel wo={wo} />
          <NotesPanel wo={wo} />
        </div>
        <aside className="space-y-6">
          <SchedulePanel wo={wo} onAssign={can.dispatch(role) ? () => setAssignOpen(true) : undefined} />
          <TimePanel wo={wo} />
          <CustomerPanel wo={wo} />
          <BillingPanel wo={wo} />
          <ActivityPanel wo={wo} />
        </aside>
      </div>

      <AssignDialog open={assignOpen} onClose={() => setAssignOpen(false)} workOrderId={wo.id} currentStart={wo.scheduledStart} currentTechId={wo.technician?.id} />
    </div>
  );
}

// ── Header actions ─────────────────────────────────────────
function Actions({ wo, onAssign }: { wo: WorkOrderDetail; onAssign: () => void }) {
  const { role } = useSession();
  const [setStatus, { isLoading }] = useSetStatusMutation();
  const [complete, setComplete] = useState(false);
  const [approve, setApprove] = useState(false);
  const router = useRouter();
  const [invoiceFromJob, { isLoading: invoicing }] = useInvoiceFromJobMutation();

  const go = async (status: WOStatus, extra: Record<string, unknown> = {}) => {
    try { await setStatus({ id: wo.id, status, ...extra }).unwrap(); toast.success(`Job ${status === "IN_PROGRESS" ? "started" : status.toLowerCase().replace("_", " ")}`); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  const dispatcher = can.dispatch(role);
  const btns: React.ReactNode[] = [];

  if (wo.status === "PENDING" && dispatcher) btns.push(<Button key="a" onClick={onAssign} icon={<UserRound className="size-4" />}>Assign technician</Button>);
  if (wo.status === "SCHEDULED") {
    btns.push(<Button key="d" variant="secondary" loading={isLoading} onClick={() => go("DISPATCHED")} icon={<Truck className="size-4" />}>On my way</Button>);
    btns.push(<Button key="s" loading={isLoading} onClick={() => go("IN_PROGRESS")} icon={<Play className="size-4" />}>Start job</Button>);
  }
  if (wo.status === "DISPATCHED") btns.push(<Button key="s" loading={isLoading} onClick={() => go("IN_PROGRESS")} icon={<Play className="size-4" />}>Start job</Button>);
  if (wo.status === "IN_PROGRESS") {
    btns.push(<Button key="p" variant="secondary" loading={isLoading} onClick={() => go("ON_HOLD")} icon={<Pause className="size-4" />}>Pause</Button>);
    btns.push(<Button key="c" onClick={() => setComplete(true)} icon={<Check className="size-4" />}>Complete job</Button>);
  }
  if (wo.status === "ON_HOLD") btns.push(<Button key="r" loading={isLoading} onClick={() => go("IN_PROGRESS")} icon={<Play className="size-4" />}>Resume</Button>);
  if (wo.status === "COMPLETED" && role !== "TECHNICIAN" && role !== "ACCOUNTANT") btns.push(<Button key="ap" variant="secondary" onClick={() => setApprove(true)} icon={<Star className="size-4" />}>Record approval</Button>);
  if (["COMPLETED", "APPROVED"].includes(wo.status) && (can.finance(role) || role === "DISPATCHER")) {
    const inv = wo.invoices.find((i) => i.status !== "VOID");
    btns.push(inv
      ? <ButtonLink key="iv" href={`/app/invoices/${inv.id}`} variant="primary" icon={<Receipt className="size-4" />}>View {inv.number}</ButtonLink>
      : <Button key="iv" loading={invoicing} icon={<Receipt className="size-4" />} onClick={async () => {
          try { const i = await invoiceFromJob(wo.id).unwrap(); toast.success(`Draft ${i.number} created`); router.push(`/app/invoices/${i.id}`); } catch (e) { toast.error(errorMessage(e)); }
        }}>Create invoice</Button>);
  }
  if (dispatcher && ["PENDING", "SCHEDULED", "DISPATCHED", "ON_HOLD"].includes(wo.status)) {
    btns.unshift(<Button key="x" variant="ghost" onClick={() => { if (confirm(`Cancel ${wo.number}? The customer's request stays on record.`)) void go("CANCELLED"); }}>Cancel job</Button>);
  }
  if (wo.status === "CANCELLED" && dispatcher) btns.push(<Button key="re" variant="secondary" onClick={() => go("PENDING")}>Reopen</Button>);

  return (
    <div className="flex flex-wrap gap-2">
      {btns}
      <CompleteDialog open={complete} onClose={() => setComplete(false)} wo={wo} onDone={(resolution) => go("COMPLETED", { resolution })} />
      <ApproveDialog open={approve} onClose={() => setApprove(false)} wo={wo} onDone={(name, rating) => go("APPROVED", { approvedByName: name, customerRating: rating })} />
    </div>
  );
}

function CompleteDialog({ open, onClose, wo, onDone }: { open: boolean; onClose: () => void; wo: WorkOrderDetail; onDone: (r: string) => Promise<void> }) {
  const [resolution, setResolution] = useState(wo.resolution ?? "");
  const pending = wo.checklist.filter((c) => !c.isDone).length;
  const missingAfter = !wo.photos.some((p) => p.kind === "AFTER");
  return (
    <Modal open={open} onClose={onClose} title="Complete job" footer={<>
      <Button variant="secondary" onClick={onClose}>Not yet</Button>
      <Button disabled={resolution.trim().length < 5} onClick={async () => { await onDone(resolution.trim()); onClose(); }}>Mark complete</Button>
    </>}>
      <Field label="What did you do?" htmlFor="res" hint="Shown to the customer on their tracking page and invoice.">
        <Textarea id="res" rows={4} value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="e.g. Replaced the run capacitor, cleaned filters and topped up 0.8 kg R32. Cooling to 14°C at outlet." />
      </Field>
      {pending || missingAfter ? (
        <ul className="mt-4 space-y-1 rounded-lg bg-amber-soft px-4 py-3 text-[13px] text-amber-deep">
          {pending ? <li>{pending} checklist item{pending > 1 ? "s are" : " is"} not ticked.</li> : null}
          {missingAfter ? <li>No “after” photo uploaded yet.</li> : null}
        </ul>
      ) : null}
    </Modal>
  );
}

function ApproveDialog({ open, onClose, wo, onDone }: { open: boolean; onClose: () => void; wo: WorkOrderDetail; onDone: (n: string, r: number) => Promise<void> }) {
  const [name, setName] = useState(wo.customer.name);
  const [rating, setRating] = useState(5);
  return (
    <Modal open={open} onClose={onClose} title="Record customer approval" description="Use this when the customer signs off in person. Customers can also approve from their tracking link." footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button onClick={async () => { await onDone(name, rating); onClose(); }}>Save approval</Button>
    </>}>
      <Field label="Approved by" htmlFor="ab"><Input id="ab" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="mt-4">
        <p className="text-[13px] font-medium text-ink-3">Customer rating</p>
        <div className="mt-2 flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} stars`}>
              <Star className={cn("size-7", n <= rating ? "fill-amber text-amber" : "text-line-strong")} />
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

// ── Main column ───────────────────────────────────────────
function ProblemPanel({ wo }: { wo: WorkOrderDetail }) {
  const a = wo.serviceRequest?.aiAnalysis;
  return (
    <Panel>
      <PanelHeader title="Reported problem" description={wo.serviceRequest ? <>From request <Link className="text-pine hover:underline" href={`/app/requests/${wo.serviceRequest.id}`}>{wo.serviceRequest.number}</Link> · {ago(wo.serviceRequest.createdAt)}</> : `Logged ${ago(wo.createdAt)}`} />
      <div className="space-y-4 p-5">
        <p className="whitespace-pre-line text-[14.5px] leading-relaxed">{wo.description}</p>
        {wo.serviceRequest?.attachments.length ? (
          <div className="flex flex-wrap gap-2">
            {wo.serviceRequest.attachments.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Customer photo" className="size-24 rounded-lg border border-line object-cover" /></a>)}
          </div>
        ) : null}
        {a ? (
          <div className="rounded-lg border border-amber/40 bg-amber-soft/40 p-4 text-[13px]">
            <div className="mb-1.5 flex items-center gap-2"><AiMark source={a.source} /><span className="text-muted">Triage · {Math.round(a.confidence * 100)}% confident</span></div>
            <p>{a.summary}</p>
            {a.safetyNotes?.length ? <p className="mt-1.5 font-medium text-rust">{a.safetyNotes.join(" ")}</p> : null}
            {a.suggestedSkills?.length ? <p className="mt-1.5 text-muted">Skills: {a.suggestedSkills.join(", ")}</p> : null}
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

function BriefPanel({ wo }: { wo: WorkOrderDetail }) {
  const { role } = useSession();
  const [gen, { isLoading }] = useAiInstructionsMutation();
  return (
    <Panel>
      <PanelHeader
        title="Technician brief"
        description="What to bring, what to check and how this site has been serviced before."
        action={role !== "ACCOUNTANT" ? (
          <Button size="sm" variant={wo.instructions ? "secondary" : "amber"} loading={isLoading} icon={<Sparkles className="size-3.5" />} onClick={async () => {
            try { await gen(wo.id).unwrap(); toast.success("Brief generated"); } catch (e) { toast.error(errorMessage(e)); }
          }}>{wo.instructions ? "Regenerate" : "Write with AI"}</Button>
        ) : null}
      />
      <div className="p-5">
        {wo.instructions ? <p className="whitespace-pre-line text-[14px] leading-relaxed text-ink-3">{wo.instructions}</p> : <p className="text-sm text-muted">No brief yet. Generate one from the job details and the customer&apos;s service history.</p>}
      </div>
    </Panel>
  );
}

function ChecklistPanel({ wo }: { wo: WorkOrderDetail }) {
  const { role } = useSession();
  const [toggle] = useToggleChecklistMutation();
  const [add, { isLoading }] = useAddChecklistMutation();
  const [label, setLabel] = useState("");
  const done = wo.checklist.filter((c) => c.isDone).length;
  const editable = role !== "ACCOUNTANT" && !["APPROVED", "CANCELLED"].includes(wo.status);
  return (
    <Panel>
      <PanelHeader title="Checklist" description={wo.checklist.length ? `${done} of ${wo.checklist.length} done` : undefined} />
      {wo.checklist.length ? <div className="h-1 bg-ink/[0.05]"><div className="h-1 bg-pine transition-all" style={{ width: `${(done / wo.checklist.length) * 100}%` }} /></div> : null}
      <ul className="divide-y divide-line">
        {wo.checklist.map((c) => (
          <li key={c.id} className="px-5 py-2.5">
            <Checkbox
              checked={c.isDone}
              onChange={(v) => editable && toggle({ id: wo.id, itemId: c.id, isDone: v }).unwrap().catch((e) => toast.error(errorMessage(e)))}
              label={<span className={cn("text-[14px]", c.isDone && "text-muted line-through decoration-line-strong")}>{c.label}</span>}
            />
          </li>
        ))}
      </ul>
      {editable ? (
        <form className="flex gap-2 border-t border-line p-3" onSubmit={async (e) => { e.preventDefault(); if (!label.trim()) return; await add({ id: wo.id, label: label.trim() }).unwrap().catch((er) => toast.error(errorMessage(er))); setLabel(""); }}>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Add a step" className="h-9" aria-label="New checklist step" />
          <Button size="sm" variant="secondary" loading={isLoading} className="h-9" icon={<Plus className="size-4" />}>Add</Button>
        </form>
      ) : null}
    </Panel>
  );
}

function PhotosPanel({ wo }: { wo: WorkOrderDetail }) {
  const { role } = useSession();
  const [upload, { isLoading }] = useUploadPhotosMutation();
  const [remove] = useDeletePhotoMutation();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<"BEFORE" | "AFTER">(wo.status === "COMPLETED" || wo.status === "IN_PROGRESS" ? "AFTER" : "BEFORE");
  const editable = role !== "ACCOUNTANT";
  const groups = [["BEFORE", "Before"], ["AFTER", "After"], ["OTHER", "Other"]] as const;
  return (
    <Panel>
      <PanelHeader title="Photos" description="Before and after shots protect you in disputes and show the work on the invoice." action={editable ? (
        <div className="flex items-center gap-2">
          <Select value={kind} onChange={(e) => setKind(e.target.value as "BEFORE" | "AFTER")} className="h-8 w-28 text-[13px]" aria-label="Photo type"><option value="BEFORE">Before</option><option value="AFTER">After</option></Select>
          <Button size="sm" variant="secondary" loading={isLoading} icon={<ImagePlus className="size-4" />} onClick={() => input.current?.click()}>Upload</Button>
          <input ref={input} type="file" accept="image/*" capture="environment" multiple hidden onChange={async (e) => {
            const files = Array.from(e.target.files ?? []);
            if (!files.length) return;
            const form = new FormData();
            files.slice(0, 6).forEach((f) => form.append("photos", f));
            form.append("kind", kind);
            try { await upload({ id: wo.id, form }).unwrap(); toast.success(`${files.length} photo${files.length > 1 ? "s" : ""} uploaded`); } catch (er) { toast.error(errorMessage(er)); }
            e.target.value = "";
          }} />
        </div>
      ) : null} />
      <div className="p-5">
        {wo.photos.length === 0 ? <Empty className="py-6" icon={<Camera className="size-5" />} title="No photos yet">Take a photo when you arrive and again when you finish.</Empty> : (
          <div className="space-y-4">
            {groups.map(([k, label]) => {
              const list = wo.photos.filter((p) => p.kind === k);
              if (!list.length) return null;
              return (
                <div key={k}>
                  <p className="mb-2 text-[13px] font-medium text-ink-3">{label}</p>
                  <div className="flex flex-wrap gap-2">
                    {list.map((p) => (
                      <div key={p.id} className="group relative">
                        <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`${label} photo`} className="size-28 rounded-lg border border-line object-cover" /></a>
                        {editable ? <button onClick={() => remove({ id: wo.id, photoId: p.id })} className="absolute right-1 top-1 hidden rounded-md bg-ink/70 p-1 text-white group-hover:block" aria-label="Remove photo"><X className="size-3.5" /></button> : null}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Panel>
  );
}

function MaterialsPanel({ wo }: { wo: WorkOrderDetail }) {
  const { role } = useSession();
  const [open, setOpen] = useState(false);
  const [remove] = useRemoveMaterialMutation();
  const editable = role !== "ACCOUNTANT" && !["APPROVED", "CANCELLED"].includes(wo.status);
  return (
    <Panel>
      <PanelHeader title="Parts & materials" description="Recorded parts are taken out of stock and added to the invoice." action={editable ? <Button size="sm" variant="secondary" icon={<Package className="size-4" />} onClick={() => setOpen(true)}>Add part</Button> : null} />
      {wo.materials.length ? (
        <table className="w-full text-sm">
          <tbody>
            {wo.materials.map((m) => (
              <tr key={m.id} className="border-b border-line last:border-0">
                <td className="px-5 py-2.5"><p className="font-medium">{m.inventoryItem.name}</p><p className="text-xs text-muted">{m.inventoryItem.sku}</p></td>
                <td className="tnum px-3 text-right text-muted">{num(m.quantity)} {m.inventoryItem.unit}</td>
                <td className="tnum px-3 text-right">{money(num(m.quantity) * num(m.unitPrice))}</td>
                <td className="w-10 pr-4 text-right">{editable ? <button onClick={() => remove({ id: wo.id, usageId: m.id }).unwrap().then(() => toast.success("Returned to stock")).catch((e) => toast.error(errorMessage(e)))} className="rounded p-1 text-faint hover:bg-rust-soft hover:text-rust" aria-label="Remove"><Trash2 className="size-4" /></button> : null}</td>
              </tr>
            ))}
            <tr><td className="px-5 py-2.5 text-[13px] text-muted">Materials total</td><td /><td className="tnum px-3 text-right font-semibold">{money(wo.totals.materialsTotal)}</td><td /></tr>
          </tbody>
        </table>
      ) : <p className="px-5 py-5 text-sm text-muted">No parts recorded.</p>}
      <MaterialDialog open={open} onClose={() => setOpen(false)} woId={wo.id} />
    </Panel>
  );
}

function MaterialDialog({ open, onClose, woId }: { open: boolean; onClose: () => void; woId: string }) {
  const [search, setSearch] = useState("");
  const { data } = useInventoryQuery({ search, pageSize: 30 }, { skip: !open });
  const [itemId, setItemId] = useState("");
  const [qty, setQty] = useState("1");
  const [add, { isLoading }] = useAddMaterialMutation();
  const item = data?.items.find((i) => i.id === itemId);
  return (
    <Modal open={open} onClose={onClose} title="Add part used" footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button loading={isLoading} disabled={!itemId || Number(qty) <= 0} onClick={async () => {
        try { await add({ id: woId, inventoryItemId: itemId, quantity: Number(qty) }).unwrap(); toast.success("Part recorded"); setItemId(""); setQty("1"); onClose(); }
        catch (e) { toast.error(errorMessage(e)); }
      }}>Record part</Button>
    </>}>
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search parts by name or SKU" aria-label="Search parts" />
      <ul className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-line scrollbar-thin">
        {data?.items.map((i) => (
          <li key={i.id}>
            <button type="button" onClick={() => setItemId(i.id)} className={cn("flex w-full items-center gap-3 border-b border-line px-3 py-2 text-left text-sm last:border-0", itemId === i.id ? "bg-pine-soft/60" : "hover:bg-paper")}>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{i.name}</span><span className="text-xs text-muted">{i.sku} · {money(i.sellPrice)} / {i.unit}</span></span>
              <span className={cn("tnum text-xs", i.isLow ? "text-rust" : "text-muted")}>{num(i.quantity)} in stock</span>
            </button>
          </li>
        ))}
      </ul>
      {item ? (
        <Field label={`Quantity (${item.unit})`} htmlFor="q" className="mt-4" hint={`${num(item.quantity)} ${item.unit} available`}>
          <Input id="q" type="number" min={0.01} step="any" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
      ) : null}
    </Modal>
  );
}

function NotesPanel({ wo }: { wo: WorkOrderDetail }) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(true);
  const [add, { isLoading }] = useAddNoteMutation();
  return (
    <Panel>
      <PanelHeader title="Notes" />
      <ul className="divide-y divide-line">
        {wo.notes.map((n) => (
          <li key={n.id} className="flex gap-3 px-5 py-3.5">
            <Avatar name={n.author ? fullName(n.author) : "Customer"} size={28} color={n.author ? "var(--color-ink-3)" : "var(--color-amber-deep)"} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px]"><span className="font-medium">{n.author ? fullName(n.author) : "Customer"}</span> <span className="text-muted">· {ago(n.createdAt)}</span> {!n.isInternal ? <Badge tone="sky" className="ml-1">Visible to customer</Badge> : null}</p>
              <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed">{n.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <form className="space-y-2 border-t border-line p-4" onSubmit={async (e) => {
        e.preventDefault(); if (!body.trim()) return;
        try { await add({ id: wo.id, body: body.trim(), isInternal: internal }).unwrap(); setBody(""); } catch (er) { toast.error(errorMessage(er)); }
      }}>
        <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a note for the team…" aria-label="Note" />
        <div className="flex items-center justify-between">
          <Checkbox checked={!internal} onChange={(v) => setInternal(!v)} label={<span className="text-[13px] text-ink-3">Show to customer</span>} />
          <Button size="sm" loading={isLoading} disabled={!body.trim()}>Add note</Button>
        </div>
      </form>
    </Panel>
  );
}

// ── Side column ───────────────────────────────────────────
function SchedulePanel({ wo, onAssign }: { wo: WorkOrderDetail; onAssign?: () => void }) {
  return (
    <Panel>
      <PanelHeader title="Schedule" action={onAssign && !["COMPLETED", "APPROVED", "CANCELLED"].includes(wo.status) ? <Button size="sm" variant="ghost" onClick={onAssign}>{wo.technician ? "Change" : "Assign"}</Button> : null} />
      <div className="space-y-4 p-5">
        {wo.technician ? (
          <div className="flex items-center gap-3">
            <Avatar name={fullName(wo.technician.user)} color={wo.technician.technicianProfile?.color} size={38} />
            <div className="min-w-0"><p className="font-medium">{fullName(wo.technician.user)}</p><p className="truncate text-xs text-muted">{wo.technician.user.phone ?? wo.technician.user.email}</p></div>
          </div>
        ) : (
          <button onClick={onAssign} disabled={!onAssign} className="flex w-full items-center gap-3 rounded-lg border border-dashed border-line-strong p-3 text-left text-sm text-muted enabled:hover:border-pine enabled:hover:text-pine">
            <UserRound className="size-5" /> No technician yet{onAssign ? " — find the best match" : ""}
          </button>
        )}
        <dl className="grid grid-cols-2 gap-3 text-[13px]">
          <div><dt className="text-muted">Visit</dt><dd className="mt-0.5 font-medium">{wo.scheduledStart ? relDay(wo.scheduledStart) : "Not scheduled"}</dd></div>
          <div><dt className="text-muted">Window</dt><dd className="mt-0.5 font-medium">{wo.scheduledStart ? `${time(wo.scheduledStart)} – ${time(wo.scheduledEnd)}` : "—"}</dd></div>
          <div><dt className="text-muted">Estimate</dt><dd className="mt-0.5 font-medium">{wo.estimatedHours ? `${num(wo.estimatedHours)} h` : "—"}</dd></div>
          <div><dt className="text-muted">Started</dt><dd className="mt-0.5 font-medium">{wo.startedAt ? time(wo.startedAt) : "—"}</dd></div>
        </dl>
      </div>
    </Panel>
  );
}

function useElapsed(since?: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!since) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [since]);
  if (!since) return null;
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function TimePanel({ wo }: { wo: WorkOrderDetail }) {
  const { role } = useSession();
  const [start, { isLoading: starting }] = useStartTimerMutation();
  const [stop, { isLoading: stopping }] = useStopTimerMutation();
  const [log, { isLoading: logging }] = useLogTimeMutation();
  const [manual, setManual] = useState(false);
  const [mins, setMins] = useState("60");
  const running = wo.totals.runningTimer;
  const elapsed = useElapsed(running?.startedAt);
  const editable = role !== "ACCOUNTANT" && !["APPROVED", "CANCELLED"].includes(wo.status);
  return (
    <Panel>
      <PanelHeader title="Time on job" description={`${fmtMinutes(wo.totals.minutes)} logged`} />
      <div className="p-5">
        {editable ? (
          <div className={cn("flex items-center justify-between rounded-lg px-4 py-3", running ? "bg-amber-soft" : "bg-paper")}>
            <div className="flex items-center gap-2.5">
              <Clock className={cn("size-5", running ? "text-amber-deep" : "text-muted")} />
              <span className="font-wide tnum text-xl font-semibold">{elapsed ?? "00:00:00"}</span>
            </div>
            {running
              ? <Button size="sm" variant="ink" loading={stopping} icon={<Square className="size-3.5" />} onClick={() => stop(wo.id).unwrap().catch((e) => toast.error(errorMessage(e)))}>Stop</Button>
              : <Button size="sm" loading={starting} icon={<Play className="size-3.5" />} onClick={() => start(wo.id).unwrap().catch((e) => toast.error(errorMessage(e)))}>Start</Button>}
          </div>
        ) : null}
        <ul className="mt-3 space-y-1.5 text-[13px]">
          {wo.timeEntries.slice(0, 6).map((t) => (
            <li key={t.id} className="flex justify-between gap-2 text-ink-3">
              <span className="truncate">{t.membership.user.firstName} · {dt(t.startedAt)}</span>
              <span className="tnum shrink-0 font-medium">{t.minutes ? fmtMinutes(t.minutes) : "running"}</span>
            </li>
          ))}
        </ul>
        {editable ? (manual ? (
          <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); try { await log({ id: wo.id, minutes: Number(mins) }).unwrap(); setManual(false); toast.success("Time logged"); } catch (er) { toast.error(errorMessage(er)); } }}>
            <Input type="number" min={1} value={mins} onChange={(e) => setMins(e.target.value)} className="h-8" aria-label="Minutes" />
            <span className="self-center text-xs text-muted">min</span>
            <Button size="sm" loading={logging}>Log</Button>
          </form>
        ) : <button className="mt-3 text-[13px] font-medium text-pine hover:underline" onClick={() => setManual(true)}>Log time manually</button>) : null}
      </div>
    </Panel>
  );
}

function CustomerPanel({ wo }: { wo: WorkOrderDetail }) {
  const c = wo.customer;
  const maps = c.latitude && c.longitude ? `https://www.google.com/maps/dir/?api=1&destination=${c.latitude},${c.longitude}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(wo.address)}`;
  return (
    <Panel>
      <PanelHeader title="Customer" action={<Link href={`/app/customers/${c.id}`} className="text-[13px] font-medium text-pine hover:underline">Profile</Link>} />
      <div className="space-y-3 p-5 text-[13.5px]">
        <p className="font-medium">{c.name}</p>
        <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="flex items-center gap-2 text-ink-3 hover:text-pine"><Phone className="size-4 text-muted" />{c.phone}</a>
        <a href={maps} target="_blank" rel="noreferrer" className="flex items-start gap-2 text-ink-3 hover:text-pine"><MapPin className="mt-0.5 size-4 shrink-0 text-muted" />{wo.address}<ExternalLink className="mt-0.5 size-3 shrink-0" /></a>
        {c.notes ? <p className="rounded-lg bg-paper px-3 py-2 text-[13px] text-ink-3">{c.notes}</p> : null}
      </div>
    </Panel>
  );
}

function BillingPanel({ wo }: { wo: WorkOrderDetail }) {
  const { role } = useSession();
  const [summarize, { isLoading }] = useAiSummaryMutation();
  const showSummary = ["COMPLETED", "APPROVED"].includes(wo.status);
  return (
    <Panel>
      <PanelHeader title="Billing" action={can.dispatch(role) || can.finance(role) ? <ButtonLink href={`/app/quotes/new?workOrderId=${wo.id}&customerId=${wo.customer.id}`} size="sm" variant="ghost" icon={<FileText className="size-4" />}>Quote</ButtonLink> : null} />
      <div className="space-y-3 p-5 text-[13.5px]">
        {wo.quotations.map((q) => <Link key={q.id} href={`/app/quotes/${q.id}`} className="flex justify-between hover:text-pine"><span>{q.number}</span><span className="tnum">{money(q.total)} · {q.status.toLowerCase()}</span></Link>)}
        {wo.invoices.map((i) => <Link key={i.id} href={`/app/invoices/${i.id}`} className="flex justify-between hover:text-pine"><span>{i.number}</span><span className="tnum">{money(i.total)} · {i.status.toLowerCase().replace("_", " ")}</span></Link>)}
        {!wo.quotations.length && !wo.invoices.length ? <p className="text-muted">Nothing billed yet. An invoice is built from logged time and parts once the job is completed.</p> : null}
        {showSummary ? (
          <div className="rounded-lg border border-amber/40 p-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12px] font-medium text-ink-3">Completion summary</span>
              <button className="inline-flex items-center gap-1 text-[12px] font-medium text-amber-deep hover:underline disabled:opacity-50" disabled={isLoading} onClick={() => summarize(wo.id).unwrap().catch((e) => toast.error(errorMessage(e)))}>
                <Sparkles className="size-3" />{wo.aiSummary ? "Rewrite" : "Write"}
              </button>
            </div>
            <p className="text-[13px] leading-relaxed text-ink-3">{wo.aiSummary ?? wo.resolution ?? "—"}</p>
          </div>
        ) : null}
        {wo.customerRating ? <p className="flex items-center gap-1 text-ink-3">Rated {wo.customerRating}<Star className="size-3.5 fill-amber text-amber" /> by {wo.approvedByName}</p> : null}
      </div>
    </Panel>
  );
}

function ActivityPanel({ wo }: { wo: WorkOrderDetail }) {
  const items = useMemo(() => [...wo.activity].reverse(), [wo.activity]);
  return (
    <Panel>
      <PanelHeader title="History" />
      <ol className="px-5 py-3">
        {items.map((a) => (
          <li key={a.id} className="relative border-l border-line pb-3 pl-4 last:pb-0">
            <span className="absolute -left-[4.5px] top-1.5 size-2 rounded-full bg-line-strong" aria-hidden />
            <p className="text-[13px] leading-snug">{a.message}</p>
            <p className="text-[11.5px] text-muted">{a.actor && typeof a.actor === "object" ? fullName(a.actor) : "System"} · {dt(a.createdAt)}</p>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
