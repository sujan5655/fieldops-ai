"use client";
import { Check, Star } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { InvoiceBadge } from "@/components/app/badges";
import { PortalFrame } from "@/components/app/portal-frame";
import { Button, Field, Input, Panel, Spinner, Textarea, cn } from "@/components/ui";
import { dt, money, num, relDay } from "@/lib/format";
import { postPublic, usePublic } from "@/lib/public";
import type { InvoiceStatus, WOStatus } from "@/lib/types";

type Track = {
  number: string; title: string; status: string; createdAt: string; contactName: string;
  organization: { name: string; phone: string | null };
  workOrder: { number: string; status: WOStatus; scheduledStart: string | null; technician: string | null; summary: string | null; rating: number | null; photos: { url: string; kind: string }[]; invoices: { number: string; status: InvoiceStatus; total: string; amountPaid: string; publicToken: string }[] } | null;
  timeline: { key: string; label: string; at: string | null; done: boolean }[];
};

export default function TrackPage() {
  const { code } = useParams<{ code: string }>();
  const { data, error, loading, reload } = usePublic<Track>(`track/${code}`);
  if (loading && !data) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;
  if (error || !data) return <PortalFrame><Panel className="p-8 text-center"><p className="font-semibold">We couldn&apos;t find that request</p><p className="mt-1 text-sm text-muted">Check the tracking link you received.</p></Panel></PortalFrame>;
  const wo = data.workOrder;
  const current = data.timeline.filter((t) => t.done).at(-1);

  return (
    <PortalFrame business={data.organization.name} phone={data.organization.phone}>
      <p className="text-sm text-muted">Request {data.number}</p>
      <h1 className="font-wide mt-1 text-[26px] font-semibold leading-tight">{data.title}</h1>
      <p className="mt-2 text-muted">
        {data.status === "REJECTED" ? `${data.organization.name} couldn't take this job. Please call them for details.`
          : wo?.status === "IN_PROGRESS" ? `${wo.technician} is working on it now.`
          : wo?.scheduledStart && ["SCHEDULED", "DISPATCHED"].includes(wo.status) ? `${wo.technician ?? "A technician"} is booked for ${relDay(wo.scheduledStart)}.`
          : current?.label}
      </p>

      <Panel className="mt-6 p-6">
        <ol className="space-y-0">
          {data.timeline.map((t, i) => (
            <li key={t.key} className="relative flex gap-4 pb-6 last:pb-0">
              {i < data.timeline.length - 1 ? <span className={cn("absolute left-[11px] top-6 h-[calc(100%-12px)] w-0.5", t.done ? "bg-pine" : "bg-line")} aria-hidden /> : null}
              <span className={cn("relative z-10 grid size-6 shrink-0 place-items-center rounded-full", t.done ? "bg-pine text-white" : "border-2 border-line-strong bg-panel")}>{t.done ? <Check className="size-3.5" /> : null}</span>
              <div><p className={cn("font-medium", !t.done && "text-muted")}>{t.label}</p>{t.at ? <p className="text-[13px] text-muted">{dt(t.at)}</p> : null}</div>
            </li>
          ))}
        </ol>
      </Panel>

      {wo?.summary ? <Panel className="mt-6 p-5"><p className="text-[13px] font-medium text-muted">Work summary</p><p className="mt-1 leading-relaxed">{wo.summary}</p></Panel> : null}
      {wo?.photos.length ? (
        <Panel className="mt-6 p-5">
          <p className="mb-3 text-[13px] font-medium text-muted">Photos from the visit</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="flex flex-wrap gap-2">{wo.photos.map((p) => <img key={p.url} src={p.url} alt={`${p.kind.toLowerCase()} photo`} className="size-24 rounded-lg object-cover" />)}</div>
        </Panel>
      ) : null}

      {wo?.status === "COMPLETED" ? <Approve code={code} defaultName={data.contactName} onDone={reload} /> : null}
      {wo?.rating ? <p className="mt-6 flex items-center gap-1 text-sm text-muted">You rated this visit {wo.rating}<Star className="size-4 fill-amber text-amber" /> — thank you.</p> : null}

      {wo?.invoices.map((i) => {
        const bal = num(i.total) - num(i.amountPaid);
        return (
          <Panel key={i.number} className="mt-6 flex items-center justify-between gap-4 p-5">
            <div><p className="font-medium">Invoice {i.number}</p><p className="mt-0.5 flex items-center gap-2 text-sm text-muted">{money(i.total)} <InvoiceBadge status={i.status} /></p></div>
            <Link href={`/invoice/${i.publicToken}`} className={cn("inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium", bal > 0 ? "bg-pine text-white hover:bg-pine-dark" : "border border-line-strong")}>{bal > 0 ? `Pay ${money(bal)}` : "View"}</Link>
          </Panel>
        );
      })}
    </PortalFrame>
  );
}

function Approve({ code, defaultName, onDone }: { code: string; defaultName: string; onDone: () => void }) {
  const [name, setName] = useState(defaultName);
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Panel className="mt-6 border-pine/40 p-5">
      <p className="font-semibold">Happy with the work?</p>
      <p className="mt-0.5 text-sm text-muted">Confirm the job is done and rate your technician.</p>
      <div className="mt-4 flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} stars`}><Star className={cn("size-8", n <= rating ? "fill-amber text-amber" : "text-line-strong")} /></button>)}</div>
      <div className="mt-4 grid gap-3">
        <Field label="Your name" htmlFor="an"><Input id="an" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Anything to add? (optional)" htmlFor="af"><Textarea id="af" rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} /></Field>
      </div>
      {err ? <p className="mt-3 text-sm text-rust">{err}</p> : null}
      <Button className="mt-4" loading={busy} disabled={!rating || name.trim().length < 2} onClick={async () => {
        setBusy(true); setErr(null);
        try { await postPublic(`track/${code}/approve`, { name, rating, feedback: feedback || undefined }); onDone(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>Approve work</Button>
    </Panel>
  );
}
