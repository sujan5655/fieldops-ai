"use client";
import { CalendarClock, MapPin, Search, Sparkles, Star, TriangleAlert, UserPlus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, Badge, Button, Field, Input, Modal, Spinner, cn } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAssignWorkOrderMutation, useCreateCustomerMutation, useCustomersQuery, useRecommendMutation, useUpdateCustomerMutation } from "@/lib/endpoints";
import type { Customer, Recommendation } from "@/lib/types";
import { AvailabilityBadge } from "./badges";

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** Search-as-you-type customer picker with inline "add new customer". */
export function CustomerPicker({ value, onChange }: { value: Customer | null; onChange: (c: Customer | null) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const search = useDebounced(q);
  const { data, isFetching } = useCustomersQuery({ search, pageSize: 8 }, { skip: !open });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-line-strong bg-panel px-3 py-2.5">
        <Avatar name={value.name} size={32} color="var(--color-ink-3)" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{value.name}</p>
          <p className="truncate text-xs text-muted">{value.phone} · {value.address}</p>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>Change</Button>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative">
      <Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" />
      <Input value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} placeholder="Search by name, phone or address" className="pl-9" aria-label="Customer" />
      {open ? (
        <div className="pop-in absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-lg border border-line bg-panel p-1 shadow-[var(--shadow-pop)] scrollbar-thin">
          {isFetching && !data ? <div className="p-3"><Spinner className="size-4" /></div> : null}
          {data?.items.map((c) => (
            <button key={c.id} type="button" onClick={() => { onChange(c); setOpen(false); }} className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left hover:bg-paper">
              <Avatar name={c.name} size={28} color="var(--color-ink-3)" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{c.name}</span>
                <span className="block truncate text-xs text-muted">{c.phone} · {c.address}</span>
              </span>
            </button>
          ))}
          {data && data.items.length === 0 ? <p className="px-3 py-2 text-sm text-muted">No customers match “{q}”.</p> : null}
          <button type="button" onClick={() => { setAdding(true); setOpen(false); }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm font-medium text-pine hover:bg-pine-soft/50">
            <UserPlus className="size-4" /> Add a new customer
          </button>
        </div>
      ) : null}
      <CustomerDialog open={adding} onClose={() => setAdding(false)} initialName={q} onCreated={(c) => { onChange(c); setAdding(false); }} />
    </div>
  );
}

export function CustomerDialog({ open, onClose, onCreated, initialName = "", customer }: { open: boolean; onClose: () => void; onCreated?: (c: Customer) => void; initialName?: string; customer?: Customer }) {
  const [create, { isLoading: creating }] = useCreateCustomerMutation();
  const [update, { isLoading: updating }] = useUpdateCustomerMutation();
  const isLoading = creating || updating;
  const [form, setForm] = useState({ type: "RESIDENTIAL", name: "", phone: "", email: "", address: "", city: "Kathmandu", notes: "" });
  useEffect(() => {
    if (open) setForm(customer
      ? { type: customer.type, name: customer.name, phone: customer.phone, email: customer.email ?? "", address: customer.address, city: customer.city, notes: customer.notes ?? "" }
      : { type: "RESIDENTIAL", name: initialName, phone: "", email: "", address: "", city: "Kathmandu", notes: "" });
  }, [open, initialName, customer]);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Modal open={open} onClose={onClose} title={customer ? "Edit customer" : "New customer"} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button form="customer-form" type="submit" loading={isLoading}>{customer ? "Save customer" : "Add customer"}</Button>
    </>}>
      <form id="customer-form" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        try {
          const body = { ...form, email: form.email || null, notes: form.notes || null } as Partial<Customer>;
          const c = customer ? await update({ id: customer.id, ...body }).unwrap() : await create(body).unwrap();
          toast.success(customer ? "Customer saved" : `${c.name} added`);
          if (customer) onClose();
          onCreated?.(c);
        } catch (err) { toast.error(errorMessage(err)); }
      }}>
        <Field label="Customer type" className="sm:col-span-2">
          <div className="flex gap-2">
            {(["RESIDENTIAL", "COMMERCIAL"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setForm((f) => ({ ...f, type: t }))} className={cn("h-9 flex-1 rounded-lg border text-sm", form.type === t ? "border-pine bg-pine-soft font-medium text-pine-dark" : "border-line-strong")}>
                {t === "RESIDENTIAL" ? "Home" : "Business"}
              </button>
            ))}
          </div>
        </Field>
        <Field label={form.type === "COMMERCIAL" ? "Business name" : "Full name"} htmlFor="c-name" className="sm:col-span-2"><Input id="c-name" value={form.name} onChange={set("name")} required minLength={2} /></Field>
        <Field label="Phone" htmlFor="c-phone"><Input id="c-phone" value={form.phone} onChange={set("phone")} placeholder="+977 98…" required /></Field>
        <Field label="Email (optional)" htmlFor="c-email"><Input id="c-email" type="email" value={form.email} onChange={set("email")} /></Field>
        <Field label="Address" htmlFor="c-addr"><Input id="c-addr" value={form.address} onChange={set("address")} placeholder="Tole, ward, house no." required /></Field>
        <Field label="City" htmlFor="c-city"><Input id="c-city" value={form.city} onChange={set("city")} /></Field>
        <Field label="Notes for technicians" htmlFor="c-notes" className="sm:col-span-2"><Input id="c-notes" value={form.notes} onChange={set("notes")} placeholder="Gate code, parking, best time to call…" /></Field>
      </form>
    </Modal>
  );
}

const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** Assign/reschedule dialog with Smart Job Assignment ranking. */
export function AssignDialog({ open, onClose, workOrderId, currentStart, currentTechId }: { open: boolean; onClose: () => void; workOrderId: string; currentStart?: string | null; currentTechId?: string | null }) {
  const [recommend, { data, isLoading }] = useRecommendMutation();
  const [assign, { isLoading: saving }] = useAssignWorkOrderMutation();
  const [start, setStart] = useState("");
  const [tech, setTech] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const d = currentStart ? new Date(currentStart) : (() => { const n = new Date(); n.setDate(n.getDate() + (n.getHours() >= 15 ? 1 : 0)); n.setHours(n.getHours() >= 15 ? 10 : n.getHours() + 1, 0, 0, 0); return n; })();
    setStart(toLocalInput(d));
    setTech(currentTechId ?? null);
  }, [open, currentStart, currentTechId]);

  useEffect(() => {
    if (open && start) void recommend({ workOrderId, scheduledStart: new Date(start).toISOString() });
  }, [open, start, workOrderId, recommend]);

  const best = data?.[0];
  const picked = useMemo(() => data?.find((r) => r.membershipId === tech), [data, tech]);

  return (
    <Modal open={open} onClose={onClose} width={620} title="Assign technician" description="Ranked by skills, availability, workload, distance and past performance." footer={<>
      {currentTechId ? <Button variant="ghost" className="mr-auto" onClick={async () => { await assign({ id: workOrderId, technicianId: null }).unwrap().catch(() => null); toast.success("Technician removed"); onClose(); }}>Unassign</Button> : null}
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button loading={saving} disabled={!tech || !start} onClick={async () => {
        try {
          await assign({ id: workOrderId, technicianId: tech, scheduledStart: new Date(start).toISOString() }).unwrap();
          toast.success(`Assigned to ${picked?.name ?? "technician"}`);
          onClose();
        } catch (e) { toast.error(errorMessage(e)); }
      }}>Assign &amp; schedule</Button>
    </>}>
      <Field label="Visit time" htmlFor="visit" className="mb-4">
        <div className="relative">
          <CalendarClock className="pointer-events-none absolute left-3 top-3 size-4 text-faint" />
          <Input id="visit" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className="pl-9" step={1800} />
        </div>
      </Field>
      {isLoading && !data ? <div className="grid place-items-center py-10"><Spinner /></div> : null}
      <ul className="space-y-2">
        {data?.map((r) => <RecommendationRow key={r.membershipId} r={r} best={r === best} selected={tech === r.membershipId} onSelect={() => setTech(r.membershipId)} />)}
      </ul>
    </Modal>
  );
}

function RecommendationRow({ r, best, selected, onSelect }: { r: Recommendation; best: boolean; selected: boolean; onSelect: () => void }) {
  return (
    <li>
      <button type="button" onClick={onSelect} aria-pressed={selected} className={cn("w-full rounded-lg border p-3 text-left transition-colors", selected ? "border-pine bg-pine-soft/40 ring-2 ring-pine/20" : "border-line hover:border-line-strong")}>
        <div className="flex items-center gap-3">
          <Avatar name={r.name} color={r.color} size={34} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{r.name}</span>
              {best ? <Badge tone="amber"><Sparkles className="size-3" />Best match</Badge> : null}
              <AvailabilityBadge value={r.availability} />
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
              {r.distanceKm != null ? <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{r.distanceKm.toFixed(1)} km</span> : null}
              <span>{r.jobsThatDay} jobs that day</span>
              {r.rating ? <span className="inline-flex items-center gap-1"><Star className="size-3 fill-amber text-amber" />{r.rating.toFixed(1)}</span> : null}
              {r.conflict ? <span className="inline-flex items-center gap-1 text-rust"><TriangleAlert className="size-3" />Time clash</span> : null}
            </div>
          </div>
          <div className="w-16 text-right">
            <p className="font-wide tnum text-lg font-semibold leading-none">{r.score}</p>
            <div className="mt-1.5 h-1 rounded-full bg-ink/[0.07]"><div className="h-1 rounded-full bg-pine" style={{ width: `${r.score}%` }} /></div>
          </div>
        </div>
        {selected || best ? <p className="mt-2 pl-[46px] text-xs leading-relaxed text-ink-3">{r.reasons.join(" · ")}</p> : null}
      </button>
    </li>
  );
}
