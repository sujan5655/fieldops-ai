"use client";
import { Mail, Phone, Star } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AvailabilityBadge, CategoryTag, StatusBadge } from "@/components/app/badges";
import { Avatar, Button, ErrorState, Field, Input, Panel, PanelHeader, Select, Skeleton, Table, Td, Th, cn } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useSaveTechProfileMutation, useTechnicianQuery } from "@/lib/endpoints";
import { CATEGORIES, CATEGORY_LABEL, can, d, fullName, num } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Availability, Category } from "@/lib/types";

const AREAS: Record<string, [number, number]> = {
  Baneshwor: [27.6915, 85.342], Thamel: [27.7154, 85.3123], Pulchowk: [27.678, 85.3168], Koteshwor: [27.6789, 85.3497], Bhaktapur: [27.671, 85.4298],
  Kalanki: [27.6934, 85.2814], Maharajgunj: [27.738, 85.3316], Boudha: [27.7215, 85.362], Chabahil: [27.7172, 85.3466], Lazimpat: [27.7226, 85.3197], Jawalakhel: [27.6726, 85.3143],
};
const COLORS = ["#1E6B52", "#2F6FB0", "#B4572E", "#7A4FA8", "#C18A1B", "#2E8C8C", "#9C3D63", "#4F6B2A"];

export default function TechnicianDetail() {
  const { id } = useParams<{ id: string }>();
  const { role } = useSession();
  const { data: t, isLoading, error, refetch } = useTechnicianQuery(id);
  const [save, { isLoading: saving }] = useSaveTechProfileMutation();
  const [form, setForm] = useState({ skills: [] as Category[], hourlyRate: "900", serviceArea: "", color: COLORS[0], availability: "AVAILABLE" as Availability, certifications: "" });

  useEffect(() => {
    if (t) setForm({
      skills: t.technicianProfile?.skills ?? [], hourlyRate: String(num(t.technicianProfile?.hourlyRate ?? 900)), serviceArea: t.technicianProfile?.serviceArea ?? "",
      color: t.technicianProfile?.color ?? COLORS[0], availability: t.technicianProfile?.availability ?? "AVAILABLE", certifications: (t.technicianProfile?.certifications ?? []).join(", "),
    });
  }, [t]);

  if (error) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (isLoading || !t) return <Skeleton className="h-96" />;
  const name = fullName(t.user);
  const editable = can.dispatch(role);

  return (
    <div>
      <Link href="/app/technicians" className="mb-2 inline-block text-[13px] text-muted hover:text-ink">← Technicians</Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Avatar name={name} color={form.color} size={56} />
        <div>
          <h1 className="font-wide text-[26px] font-semibold">{name}</h1>
          <div className="mt-1 flex flex-wrap gap-x-4 text-[13.5px] text-ink-3">
            {t.user.phone ? <span className="inline-flex items-center gap-1.5"><Phone className="size-4 text-muted" />{t.user.phone}</span> : null}
            <span className="inline-flex items-center gap-1.5"><Mail className="size-4 text-muted" />{t.user.email}</span>
            <AvailabilityBadge value={t.technicianProfile?.availability ?? "AVAILABLE"} />
          </div>
        </div>
        <dl className="ml-auto flex gap-8 text-right">
          <div><dt className="text-[12px] text-muted">Hours (30d)</dt><dd className="font-wide tnum text-xl font-semibold">{t.summary.hours30}</dd></div>
          <div><dt className="text-[12px] text-muted">Jobs done</dt><dd className="font-wide tnum text-xl font-semibold">{t.summary.completed}</dd></div>
          <div><dt className="text-[12px] text-muted">Rating</dt><dd className="font-wide tnum inline-flex items-center gap-1 text-xl font-semibold">{t.summary.rating ?? "—"}{t.summary.rating ? <Star className="size-4 fill-amber text-amber" /> : null}</dd></div>
        </dl>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel>
          <PanelHeader title="Recent jobs" />
          <Table>
            <thead><tr><Th>Job</Th><Th>Customer</Th><Th>Service</Th><Th>Date</Th><Th>Status</Th></tr></thead>
            <tbody>{t.assignedWorkOrders.map((w) => (
              <tr key={w.id} className="hover:bg-paper/60">
                <Td><Link href={`/app/work-orders/${w.id}`} className="hover:underline"><span className="block text-xs text-muted">{w.number}</span><span className="font-medium">{w.title}</span></Link></Td>
                <Td className="text-[13px]">{w.customer.name}</Td><Td><CategoryTag category={w.category} /></Td>
                <Td className="text-[13px] text-muted">{d(w.completedAt ?? w.scheduledStart)}</Td><Td><StatusBadge status={w.status} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        </Panel>

        <Panel>
          <PanelHeader title="Profile" description="Used by smart assignment to match jobs." />
          <form className="space-y-4 p-5" onSubmit={async (e) => {
            e.preventDefault();
            const area = AREAS[form.serviceArea];
            try {
              await save({
                membershipId: id, skills: form.skills, hourlyRate: Number(form.hourlyRate), serviceArea: form.serviceArea || null, color: form.color, availability: form.availability,
                certifications: form.certifications.split(",").map((s) => s.trim()).filter(Boolean),
                ...(area ? { baseLatitude: area[0], baseLongitude: area[1] } : {}),
              }).unwrap();
              toast.success("Profile saved");
            } catch (er) { toast.error(errorMessage(er)); }
          }}>
            <fieldset disabled={!editable} className="space-y-4">
              <div>
                <p className="mb-2 text-[13px] font-medium text-ink-3">Skills</p>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((c) => {
                    const on = form.skills.includes(c);
                    return <button key={c} type="button" aria-pressed={on} onClick={() => setForm((f) => ({ ...f, skills: on ? f.skills.filter((s) => s !== c) : [...f.skills, c] }))} className={cn("h-8 rounded-lg border px-3 text-[13px]", on ? "border-pine bg-pine-soft font-medium text-pine-dark" : "border-line-strong text-ink-3")}>{CATEGORY_LABEL[c]}</button>;
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Hourly rate (Rs)" htmlFor="rate"><Input id="rate" type="number" min={0} value={form.hourlyRate} onChange={(e) => setForm((f) => ({ ...f, hourlyRate: e.target.value }))} /></Field>
                <Field label="Status" htmlFor="av"><Select id="av" value={form.availability} onChange={(e) => setForm((f) => ({ ...f, availability: e.target.value as Availability }))}><option value="AVAILABLE">Available</option><option value="ON_JOB">On a job</option><option value="OFF_DUTY">Off duty</option><option value="ON_LEAVE">On leave</option></Select></Field>
              </div>
              <Field label="Base area" htmlFor="area" hint="Used to estimate travel distance.">
                <Select id="area" value={form.serviceArea} onChange={(e) => setForm((f) => ({ ...f, serviceArea: e.target.value }))}>
                  <option value="">Not set</option>{Object.keys(AREAS).map((a) => <option key={a} value={a}>{a}</option>)}
                  {form.serviceArea && !AREAS[form.serviceArea] ? <option value={form.serviceArea}>{form.serviceArea}</option> : null}
                </Select>
              </Field>
              <Field label="Certifications" htmlFor="certs" hint="Comma separated."><Input id="certs" value={form.certifications} onChange={(e) => setForm((f) => ({ ...f, certifications: e.target.value }))} /></Field>
              <div>
                <p className="mb-2 text-[13px] font-medium text-ink-3">Board colour</p>
                <div className="flex gap-2">{COLORS.map((c) => <button key={c} type="button" onClick={() => setForm((f) => ({ ...f, color: c }))} className={cn("size-7 rounded-full ring-offset-2", form.color === c && "ring-2 ring-ink")} style={{ background: c }} aria-label={`Colour ${c}`} />)}</div>
              </div>
            </fieldset>
            {editable ? <Button type="submit" loading={saving} className="w-full">Save profile</Button> : null}
          </form>
        </Panel>
      </div>
    </div>
  );
}
