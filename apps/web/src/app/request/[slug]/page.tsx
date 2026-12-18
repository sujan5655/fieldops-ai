"use client";
import { CheckCircle2, ImagePlus, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { PortalFrame } from "@/components/app/portal-frame";
import { Button, Field, Input, Panel, Spinner, Textarea } from "@/components/ui";
import { usePublic } from "@/lib/public";

type Org = { name: string; slug: string; phone: string | null; city: string | null };

export default function RequestService() {
  const { slug } = useParams<{ slug: string }>();
  const { data: org, error, loading } = usePublic<Org>(`orgs/${slug}`);
  const [form, setForm] = useState({ contactName: "", contactPhone: "", contactEmail: "", address: "", title: "", description: "", preferredDate: "" });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: string; trackingCode: string } | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  if (loading) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;
  if (error || !org) return <PortalFrame><Panel className="p-8 text-center"><p className="font-semibold">This request form doesn&apos;t exist</p><p className="mt-1 text-sm text-muted">Check the link with the business.</p></Panel></PortalFrame>;

  if (done) {
    return (
      <PortalFrame business={org.name} phone={org.phone}>
        <Panel className="p-8 text-center">
          <CheckCircle2 className="mx-auto size-12 text-pine" />
          <h1 className="font-wide mt-4 text-2xl font-semibold">Request received</h1>
          <p className="mt-2 text-muted">{org.name} will call you to confirm a visit time. Your reference is <span className="font-semibold text-ink">{done.number}</span>.</p>
          <Link href={`/track/${done.trackingCode}`} className="mt-6 inline-flex h-11 items-center rounded-lg bg-pine px-5 font-medium text-white hover:bg-pine-dark">Track your request</Link>
          <p className="mt-3 text-xs text-muted">Bookmark that page — it updates when a technician is assigned and on the way.</p>
        </Panel>
      </PortalFrame>
    );
  }

  return (
    <PortalFrame business={org.name} phone={org.phone}>
      <h1 className="font-wide text-[28px] font-semibold leading-tight">Request a service visit</h1>
      <p className="mt-2 text-muted">Tell {org.name} what&apos;s wrong. Photos help the technician bring the right parts.</p>
      <form className="mt-8 space-y-5" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        const fd = new FormData();
        Object.entries(form).forEach(([k, v]) => fd.append(k, v));
        files.forEach((f) => fd.append("photos", f));
        try {
          const r = await fetch(`/api/public/orgs/${slug}/requests`, { method: "POST", body: fd });
          const body = await r.json();
          if (!r.ok) throw new Error(body.errors ? (Object.values(body.errors)[0] as string[])[0] : body.message);
          setDone(body.data);
        } catch (er) { setErr((er as Error).message); } finally { setBusy(false); }
      }}>
        <Panel className="space-y-4 p-5">
          <Field label="What needs fixing?" htmlFor="t"><Input id="t" value={form.title} onChange={set("title")} placeholder="e.g. AC not cooling, geyser leaking" required minLength={3} /></Field>
          <Field label="Describe the problem" htmlFor="d" hint="When did it start? Any error codes, sounds or smells?"><Textarea id="d" rows={5} value={form.description} onChange={set("description")} required minLength={10} /></Field>
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink-3">Photos (optional, up to 5)</p>
            <div className="flex flex-wrap gap-2">
              {files.map((f, i) => (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={URL.createObjectURL(f)} alt="" className="size-20 rounded-lg object-cover" />
                  <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 rounded-full bg-ink p-0.5 text-white" aria-label="Remove photo"><X className="size-3.5" /></button>
                </div>
              ))}
              {files.length < 5 ? (
                <label className="grid size-20 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-line-strong text-muted hover:border-pine hover:text-pine">
                  <ImagePlus className="size-6" />
                  <input type="file" accept="image/*" multiple hidden onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 5))} />
                </label>
              ) : null}
            </div>
          </div>
        </Panel>
        <Panel className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Your name" htmlFor="n"><Input id="n" autoComplete="name" value={form.contactName} onChange={set("contactName")} required /></Field>
          <Field label="Mobile number" htmlFor="p"><Input id="p" type="tel" autoComplete="tel" value={form.contactPhone} onChange={set("contactPhone")} placeholder="98XXXXXXXX" required /></Field>
          <Field label="Address" htmlFor="a" className="sm:col-span-2" hint="Tole, ward and a landmark the technician can find."><Input id="a" autoComplete="street-address" value={form.address} onChange={set("address")} required /></Field>
          <Field label="Email (optional)" htmlFor="em"><Input id="em" type="email" value={form.contactEmail} onChange={set("contactEmail")} /></Field>
          <Field label="Preferred date (optional)" htmlFor="pd"><Input id="pd" type="date" value={form.preferredDate} onChange={set("preferredDate")} /></Field>
        </Panel>
        {err ? <p role="alert" className="rounded-lg bg-rust-soft px-3 py-2 text-sm text-rust">{err}</p> : null}
        <Button type="submit" size="lg" className="w-full" loading={busy}>Send request</Button>
      </form>
    </PortalFrame>
  );
}
